export interface ClaimIdentity{name:string;duprId:string}
export const normalizeClaimName=(name:string)=>name.trim().replace(/\s+/g,' ');
export const normalizeClaimDupr=(id:string)=>id.replace(/\s+/g,'').toUpperCase();
/** This client check is guidance; the claim RPC repeats identity and ownership checks. */
export function claimIdentityProblem(identity:ClaimIdentity,recordedName:string):string|null{
 const name=normalizeClaimName(identity.name),dupr=normalizeClaimDupr(identity.duprId);
 if(!name)return 'Enter your full player name as recorded on this profile.';
 if(!dupr)return 'Enter your DUPR ID.';
 if(!/^[A-Z0-9-]{3,20}$/.test(dupr))return 'Enter a valid DUPR ID: 3 to 20 letters or numbers.';
 if(name.toLocaleLowerCase()!==normalizeClaimName(recordedName).toLocaleLowerCase())return 'That name does not match this player profile. Ask the organiser or RallyQ admin to correct the record if needed.';
 return null;
}
