export type Tab = 'surplus' | 'sort' | 'impact'
export type Profile = 'us_epa' | 'eu' | 'china' | 'campus'
export interface Post {
  id: number; kind: 'donor'|'recipient'; name: string; item: string; category: 'food'|'material';
  quantity_kg: number; remaining_kg: number; expires_at: string; perishability: number;
  lat: number; lng: number; tags: string[]; requirements: string[];
}
export interface Stop { type: 'pickup'|'delivery'; post_id: number; name: string; item: string; lat: number; lng: number; kg: number; eta_minutes: number; load_kg: number }
export interface Route { id: number; status: string; start: {lat:number;lng:number}; stops: Stop[]; matches: {donor:string;recipient:string;kg:number}[]; rescued_kg:number; food_kg:number; estimated_km:number; estimated_minutes:number; peak_load_kg:number; estimated_meals:number; method:string; unassigned: {id:number;name:string;reason:string}[] }
export interface Impact { diverted_kg:number; co2e_kg:number; meals:number; completed_routes:number; entries: {id:number;route_id:number;diverted_kg:number;co2e_kg:number;meals:number;created_at:string}[]; leaderboard: {participant:string;attempts:number;correct:number;accuracy:number}[]; verification:string; methodology: {source:string;version:string;formula:string;limitations:string;meal_mass_kg:number} }
export interface Classification { category:string; label:string; confidence:number; breakdown: {category:string;label:string;confidence:number}[]; source:string; review_required:boolean; note:string; fallback_reason?:string; stream:string; bin:string; preparation:string[]; contamination:string; profile_note:string; evidence:{mean_rgb:number[];saturation:number;texture:number;keywords:string[];nearest_visual_sample?:string} }
export const samples = [
  {id:'bottle',name:'Plastic bottle',hint:'reusable other plastic bottle'},
  {id:'cardboard',name:'Cardboard',hint:'clean cardboard box'},
  {id:'can',name:'Metal can',hint:'empty metal can'},
  {id:'glass',name:'Glass bottle',hint:'empty glass jar'},
  {id:'residual',name:'Food pouch',hint:'residual trash wrapper'},
]
export const profiles: Record<Profile,string> = {us_epa:'US EPA',eu:'EU',china:'China 4-Bin',campus:'Campus Lab'}
