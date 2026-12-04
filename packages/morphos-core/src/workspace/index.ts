import {createStore} from 'zustand/vanilla';
import {IntentSchema,type Intent,type WorkspaceKey} from '../intent';
import {LayoutModelSchema,type Layout} from '../composer';
import type {StructuredError} from '../errors';
import type {SimulatedDataStore} from '../data';
export interface WorkspaceState {workspaceKey:WorkspaceKey|null;layout:Layout|null;status:'idle'|'transforming'|'error';error:StructuredError|null;previousWorkspace:WorkspaceKey|null}
export interface WorkspaceStore extends WorkspaceState {beginTransformation(intent:Intent):void;commitTransformation(layout:Layout):void;abortTransformation(error:StructuredError):void;resetError():void}
export function createWorkspaceStore<S,E>(key:WorkspaceKey,dataStore:SimulatedDataStore<S,E>){let pending:WorkspaceKey|null=null;return createStore<WorkspaceStore & {readonly dataStore:SimulatedDataStore<S,E>}>((set,get)=>({workspaceKey:key,layout:null,status:'idle',error:null,previousWorkspace:null,dataStore,
 beginTransformation(input){if(get().status==='transforming')return;const result=IntentSchema.safeParse(input);if(!result.success){set({status:'error',error:{code:'INVALID_INTENT',message:'Invalid intent'}});return;}pending=result.data.workspace;set({status:'transforming',previousWorkspace:get().workspaceKey,error:null});},
 commitTransformation(input){if(get().status!=='transforming')return;const result=LayoutModelSchema.safeParse(input);if(!result.success||result.data.workspaceKey!==pending){get().abortTransformation({code:'INVALID_LAYOUT',message:'Layout does not match pending intent'});return;}set({workspaceKey:result.data.workspaceKey,layout:result.data,status:'idle',error:null});pending=null;},
 abortTransformation(error){pending=null;set({status:'error',error});},resetError(){if(get().status==='error')set({status:'idle',error:null});}}));}
