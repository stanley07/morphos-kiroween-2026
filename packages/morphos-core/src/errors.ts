export interface StructuredError {code:string;message:string;fields?:Record<string,string[]>;context?:Record<string,unknown>}
export type Result<T,E=StructuredError>={ok:true;value:T}|{ok:false;error:E};
export class CoreError extends Error {constructor(public readonly error:StructuredError){super(error.message);}}
