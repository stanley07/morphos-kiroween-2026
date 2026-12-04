import {z} from 'zod';
import type {ComponentType} from 'react';
export const RegionSchema=z.enum(['header','main','sidebar','footer']);
export const ModuleContractSchema=z.object({id:z.string().min(1),displayName:z.string().min(1),version:z.string().regex(/^\d+\.\d+\.\d+$/),capabilities:z.array(z.enum(['read:data','write:data','publish:events','subscribe:events'])),requiredPermissions:z.array(z.string().min(1)),inputSchema:z.instanceof(z.ZodType).optional(),outputSchema:z.instanceof(z.ZodType).optional(),region:RegionSchema,order:z.number().int().nonnegative()}).strict();
export type ModuleContract=z.infer<typeof ModuleContractSchema>;
export interface RegisteredModule {contract:ModuleContract;component:ComponentType<Record<string,unknown>>}
export interface ModuleRegistry {register(contract:ModuleContract,component:RegisteredModule['component']):void;resolve(id:string):RegisteredModule|undefined;list():ModuleContract[];has(id:string):boolean;seal():void}
export class RegistrationError extends Error {}
export function createModuleRegistry():ModuleRegistry {const modules=new Map<string,RegisteredModule>();let sealed=false;return {
 register(contract,component){const parsed=ModuleContractSchema.safeParse(contract);if(sealed||!parsed.success||modules.has(parsed.data.id)||typeof component!=='function')throw new RegistrationError('Invalid, duplicate or late registration');modules.set(parsed.data.id,{contract:parsed.data,component});},
 resolve(id){const found=modules.get(id);return found?{component:found.component,contract:ModuleContractSchema.parse(found.contract)}:undefined;},list(){return [...modules.values()].map(m=>ModuleContractSchema.parse(m.contract));},has(id){return modules.has(id);},seal(){sealed=true;}};}
