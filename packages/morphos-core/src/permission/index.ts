import type {Result} from '../errors';
export type Permission=string;
export interface AuthorizationContext {principal:string;grants:ReadonlySet<Permission>}
export interface PermissionChecker {can(ctx:AuthorizationContext,permission:Permission):boolean;canAll(ctx:AuthorizationContext,permissions:readonly Permission[]):boolean;missing(ctx:AuthorizationContext,permissions:readonly Permission[]):Permission[]}
export const PermissionChecker:PermissionChecker={can:(c,p)=>!!c.principal&&c.grants.has(p),canAll:(c,ps)=>ps.every(p=>PermissionChecker.can(c,p)),missing:(c,ps)=>ps.filter(p=>!PermissionChecker.can(c,p))};
export const VIEWER_GRANTS:ReadonlySet<Permission>=new Set(['stock:read','balances:read','alerts:read','incidents:read','resources:read','severity:read','timeline:read']);
export const OPERATOR_GRANTS:ReadonlySet<Permission>=new Set([...VIEWER_GRANTS,'sales:write','incidents:update']);
export const ADMIN_GRANTS:ReadonlySet<Permission>=new Set([...OPERATOR_GRANTS,'stock:write','resources:write']);
export function executeAuthorizedAction<T>(ctx:AuthorizationContext,permissions:readonly Permission[],action:()=>T):Result<T>{if(!PermissionChecker.canAll(ctx,permissions))return {ok:false,error:{code:'PERMISSION_DENIED',message:'Action not permitted'}};return {ok:true,value:action()};}
