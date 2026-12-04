import {z} from 'zod';
import {IntentSchema,type Intent,type WorkspaceKey} from '../intent';
import {RegionSchema,type ModuleRegistry} from '../registry';
import type {AuthorizationContext,PermissionChecker} from '../permission';
import {CoreError} from '../errors';
export const LayoutRegionSchema=z.object({moduleId:z.string().min(1),region:RegionSchema,order:z.number().int().nonnegative(),initialProps:z.record(z.unknown()).optional()}).strict();
export const LayoutModelSchema=z.object({id:z.string().uuid(),workspaceKey:z.enum(['retail','command']),regions:z.array(LayoutRegionSchema).min(1),composedAt:z.string().datetime()}).strict();
export type Layout=z.infer<typeof LayoutModelSchema>;
export type LayoutRegion=z.infer<typeof LayoutRegionSchema>;
export interface ComposerResult {layout:Layout;denied:Array<{moduleId:string;reason:string}>;warnings:Array<{moduleId:string;message:string}>}
export const INTENT_PLANS:Readonly<Record<WorkspaceKey,{readonly modules:readonly string[]}>>=Object.freeze({retail:Object.freeze({modules:Object.freeze(['stock','sales','balances','alerts'])}),command:Object.freeze({modules:Object.freeze(['incidents','resources','severity','timeline'])})});
export function compose(input:Intent,registry:ModuleRegistry,checker:PermissionChecker,ctx:AuthorizationContext,onWarning?:(warning:{moduleId:string;message:string})=>void):ComposerResult{
 const parsed=IntentSchema.safeParse(input);if(!parsed.success)throw new CoreError({code:'INVALID_INTENT',message:'Invalid intent',fields:parsed.error.flatten().fieldErrors});const intent=parsed.data;registry.seal();const regions:LayoutRegion[]=[];const denied:ComposerResult['denied']=[];const warnings:ComposerResult['warnings']=[];
 for(const moduleId of INTENT_PLANS[intent.workspace].modules){const found=registry.resolve(moduleId);if(!found){const warning={moduleId,message:'Not in registry'};warnings.push(warning);onWarning?.(warning);continue;}const c=found.contract;if(c.requiredPermissions.length&&!checker.canAll(ctx,c.requiredPermissions)){denied.push({moduleId,reason:'Permission denied'});continue;}regions.push({moduleId,region:c.region,order:c.order});}
 regions.sort((a,b)=>a.region<b.region?-1:a.region>b.region?1:a.order-b.order);const layout=LayoutModelSchema.safeParse({id:intent.id,workspaceKey:intent.workspace,regions,composedAt:intent.resolvedAt});if(!layout.success)throw new CoreError({code:'INVALID_LAYOUT',message:'No valid authorized workspace',context:{denied,warnings}});return {layout:layout.data,denied,warnings};}
