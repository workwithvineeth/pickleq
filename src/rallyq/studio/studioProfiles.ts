import type {SupabaseClient} from '@supabase/supabase-js';
import {rallyStudioClient} from '../private/backend';
import type {ClaimPreview} from '../../club/playerStudio';

export interface StudioProfileSummary {profileId:string;name:string;club:string;claimed:boolean;mine:boolean}
export interface DuprProfile {profileId:string;name:string;public:boolean;mine:boolean;claimed:boolean;canClaim:boolean}
type Row=Record<string,unknown>;
export const normalizeDuprId=(value:string)=>value.trim().toUpperCase();
export const validDuprId=(value:string)=>/^[A-Z0-9-]{3,20}$/.test(normalizeDuprId(value));
const row=(v:unknown):Row=>v&&typeof v==='object'?v as Row:{};
const str=(v:unknown)=>typeof v==='string'?v:'';
export async function searchStudioProfiles(query:string,client:SupabaseClient=rallyStudioClient()):Promise<StudioProfileSummary[]>{
 const {data,error}=await client.rpc('studio_search_profiles',{p_query:query.trim().slice(0,80),p_limit:100});
 if(error)throw new Error('Could not load player profiles. Try again.');
 return (Array.isArray(data)?data:[]).map(v=>{const r=row(v);return{profileId:str(r.profile_id),name:str(r.name),club:str(r.club),claimed:!!r.claimed,mine:!!r.mine};});
}
export async function lookupDuprProfile(id:string,client:SupabaseClient=rallyStudioClient()):Promise<DuprProfile|null>{
 if(!validDuprId(id))return null;
 const {data,error}=await client.rpc('studio_dupr_profile',{p_dupr:normalizeDuprId(id)});
 if(error)throw new Error('Could not check this DUPR ID. Try again.');
 if(!data)return null;const r=row(data);
 return{profileId:str(r.profile_id),name:str(r.name),public:!!r.public,mine:!!r.mine,claimed:!!r.claimed,canClaim:!!r.can_claim};
}
export async function studioProfileClaimPreview(profileId:string,client:SupabaseClient=rallyStudioClient()):Promise<ClaimPreview|{error:string;mine?:boolean}>{
 const {data,error}=await client.rpc('studio_profile_claim_preview',{p_profile:profileId});
 if(error)throw new Error('Could not check this profile. Try again.');
 const r=row(data);if(r.error)return{error:str(r.error),mine:!!r.mine};
 return{playerId:str(r.player_id),name:str(r.name),club:str(r.club),matches:Number(r.matches)||0,wins:Number(r.wins)||0,tournaments:(Array.isArray(r.tournaments)?r.tournaments:[]).map(v=>{const t=row(v);return{name:str(t.name),date:str(t.date)};})};
}

export interface ClaimRequestStatus{profileId:string;status:'pending'|'approved'|'rejected'|'withdrawn';name:string;createdAt:string}
/** Ask RallyQ to verify a claim. Nothing is linked until a RallyQ admin approves it. */
export async function requestStudioClaim(profileId:string,input:{name:string;duprId:string;note:string},client:SupabaseClient=rallyStudioClient()):Promise<{pending:boolean;mine:boolean}>{
 const {data,error}=await client.rpc('studio_request_claim',{p_profile:profileId,p_name:input.name,p_dupr:input.duprId||null,p_note:input.note||null});
 if(error)throw new Error(error.message||'Could not send your request. Try again.');
 const r=row(data);return{pending:!!r.pending,mine:!!r.mine};
}
export async function myStudioClaimRequests(client:SupabaseClient=rallyStudioClient()):Promise<ClaimRequestStatus[]>{
 const {data,error}=await client.rpc('studio_my_claim_requests');
 if(error)return[];
 return(Array.isArray(data)?data:[]).map(v=>{const r=row(v);return{profileId:str(r.profile_id),status:str(r.status) as ClaimRequestStatus['status'],name:str(r.name),createdAt:str(r.created_at)};});
}
