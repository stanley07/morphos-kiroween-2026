import type {Result,StructuredError} from '../errors';
/** Synchronous initialize resets to the same synthetic seed on repeated calls. */
export interface SimulatedDataStore<S,E>{initialize():void;getState():Readonly<S>;dispatch(event:E):Result<S,StructuredError>;subscribe(listener:()=>void):()=>void;reset():void}
