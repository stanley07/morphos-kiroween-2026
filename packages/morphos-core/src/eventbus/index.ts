import {useEffect} from 'react';
export type EventMap=object;
export interface EventBus<T extends EventMap>{emit<K extends keyof T>(event:K,payload:T[K]):void;subscribe<K extends keyof T>(event:K,handler:(payload:T[K])=>void):()=>void;unsubscribe<K extends keyof T>(event:K,handler:(payload:T[K])=>void):void;destroy():void}
export function createEventBus<T extends EventMap>():EventBus<T>{const handlers=new Map<keyof T,Set<(value:never)=>void>>();let destroyed=false;return {
 emit(event,payload){if(!destroyed)for(const handler of [...(handlers.get(event)??[])]){if(destroyed)break;handler(payload as never);}},
 subscribe(event,handler){if(destroyed)return ()=>{};const set=handlers.get(event)??new Set();handlers.set(event,set);set.add(handler as (value:never)=>void);return ()=>{set.delete(handler as (value:never)=>void);};},
 unsubscribe(event,handler){handlers.get(event)?.delete(handler as (value:never)=>void);},destroy(){destroyed=true;handlers.clear();}};}
export function useEventBus<T extends EventMap,K extends keyof T>(bus:EventBus<T>,event:K,handler:(payload:T[K])=>void):void{useEffect(()=>bus.subscribe(event,handler),[bus,event,handler]);}