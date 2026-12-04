import {z} from 'zod';
import type {StructuredError} from '../errors';
export const IntentSchema=z.object({id:z.string().uuid(),raw:z.string().min(1),workspace:z.enum(['retail','command']),params:z.record(z.unknown()).optional(),source:z.enum(['adapter','fallback','direct']),resolvedAt:z.string().datetime()}).strict();
export type Intent=z.infer<typeof IntentSchema>;
export type WorkspaceKey=Intent['workspace'];
export interface IntentAdapterContract {readonly name:string;resolve(raw:string,signal:AbortSignal):Promise<Intent>;healthCheck():Promise<boolean>}
export interface DeterministicFallback {readonly rules:ReadonlyMap<string,WorkspaceKey>;resolve(raw:string):Intent|StructuredError}
const rules=new Map<string,WorkspaceKey>([['retail','retail'],['store','retail'],['shop','retail'],['command','command'],['incident','command'],['emergency','command']]);
export const DeterministicFallback:DeterministicFallback={get rules(){return new Map(rules);},resolve(raw){const text=typeof raw==='string'?raw.trim().toLowerCase():'';const workspace=rules.get(text);if(!workspace)return {code:'UNRESOLVABLE_INTENT',message:'Choose retail or command.',fields:{raw:['Unknown intent']}};return IntentSchema.parse({id:workspace==='retail'?'00000000-0000-4000-8000-000000000001':'00000000-0000-4000-8000-000000000002',raw:text,workspace,source:'fallback',resolvedAt:'1970-01-01T00:00:00.000Z'});}};
