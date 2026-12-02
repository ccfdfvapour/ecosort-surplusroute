// Real in-browser image features + keywords. No API or network model required.
import type { Classification, Profile } from './types'
const terms:Record<string,[string,string[]]> = {
  plastic_1:['PET · Plastic #1',['pet','bottle']], plastic_2:['HDPE · Plastic #2',['hdpe','detergent','milk jug']],
  plastic_3:['PVC · Plastic #3',['pvc','vinyl']],plastic_4:['LDPE · Plastic #4',['ldpe','film','bag','wrap']],
  plastic_5:['PP · Plastic #5',['pp','yogurt','tub']],plastic_6:['PS · Plastic #6',['ps','foam','styrofoam']],
  plastic_7:['Other · Plastic #7',['pla','bioplastic','other plastic','reusable']],organic:['Compostable organics',['banana','peel','food','coffee','scraps','apple']],
  paper:['Paper & cardboard',['cardboard','paper','box']], metal:['Metal packaging',['can','metal','aluminum']],glass:['Glass packaging',['glass','jar']],
  hazardous:['Hazardous waste',['battery','batteries','chemical','paint','solvent','needle','syringe']],ewaste:['E-waste',['phone','laptop','charger','circuit']],landfill:['Residual / landfill',['residual','trash','wrapper','diaper','tissue']]
}
function pixels(img:CanvasImageSource) {
  const canvas=document.createElement('canvas');canvas.width=96;canvas.height=96
  const ctx=canvas.getContext('2d', {willReadFrequently:true})!;ctx.drawImage(img,0,0,96,96)
  const data=ctx.getImageData(0,0,96,96).data
  const mean=[0,0,0]; let texture=0,saturation=0
  for(let i=0;i<data.length;i+=4){for(let c=0;c<3;c++)mean[c]+=data[i+c]/255;const max=Math.max(data[i],data[i+1],data[i+2]);saturation+=max?(max-Math.min(data[i],data[i+1],data[i+2]))/max:0;if(i>=384)texture+=Math.abs(data[i]-data[i-384])/255}
  return [...mean.map(v=>v/(96*96)),saturation/(96*96),texture/(96*95)]
}
async function load(src:string){const img=new Image();img.src=src;await img.decode();if(img.naturalWidth*img.naturalHeight>20_000_000)throw new Error('Image exceeds 20 megapixels. Resize before uploading.');return img}
export async function browserClassify(file:File,hint:string,profile:Profile):Promise<Classification>{
  const url=URL.createObjectURL(file)
  let vec:number[]
  try{vec=pixels(await load(url))}finally{URL.revokeObjectURL(url)}
  const scores:Record<string,number>=Object.fromEntries(Object.keys(terms).map(k=>[k,.15]));const keywords:string[]=[]
  scores.organic+=Math.max(0,vec[1]-vec[2])*1.5;scores.paper+=Math.max(0,vec[0]-vec[2])
  const prototypes:Record<string,string>={bottle:'plastic_7',cardboard:'paper',can:'metal',glass:'glass',residual:'landfill'}
  await Promise.all(Object.entries(prototypes).map(async([id,cat])=>{try{const ref=pixels(await load('/samples/'+id+'.jpg'));const d=Math.sqrt(vec.reduce((s,v,i)=>s+(v-ref[i])**2,0));scores[cat]+=.8*Math.exp(-4*d)}catch{/* Weak priors still work if a bundled asset is unavailable. */}}))
  for(const [cat,[,words]] of Object.entries(terms)){const hits=words.filter(w=>new RegExp('(^|\\W)'+w+'($|\\W)','i').test(hint));if(hits.length){scores[cat]+=2+Math.max(...hits.map(w=>w.split(' ').length))*.6;keywords.push(...hits)}}
  if(/battery|batteries|chemical|biohazard|solvent|needle|syringe/i.test(hint))scores.hazardous+=6
  const ordered=Object.keys(scores).sort((a,b)=>scores[b]-scores[a]);const cat=ordered[0];const confidence=keywords.length?.86:.48
  let stream='recycling', bin=profile==='china'?'Recyclable waste · 可回收物':'Recycling · verify local acceptance'
  let preparation=['Empty contents, rinse residue and let dry.','Check the material label and local collection acceptance.']
  let contamination='Food and liquids can soil paper fibers. Mixed polymers can reduce the quality of recovered plastics.'
  if(cat==='organic'){stream='organics';bin=profile==='china'?'Wet waste · 湿垃圾':'Separate food-scrap / bio-waste collection';preparation=['Remove packaging, stickers and cutlery.','Use organics collection only where accepted.'];contamination='Plastic fragments persist in compost; food soils dry recyclables.'}
  if(['plastic_3','plastic_4','plastic_6','plastic_7','hazardous','ewaste'].includes(cat)){stream='special';bin='Specialist collection · verify acceptance';preparation=['Keep out of mixed curbside recycling.','Check resin labels or approved drop-off instructions.'];contamination='Films tangle sorting equipment; batteries can cause fires and chemicals can expose workers.'}
  if(cat==='landfill'){stream='residual';bin=profile==='china'?'Dry waste · 干垃圾':'Residual / landfill';preparation=['Separate clean recyclable components.','Contain residual waste for local collection.']}
  if(cat==='paper')preparation=['Flatten clean cardboard and keep dry.','Separate greasy sections; compost only where accepted.']
  if(cat==='hazardous')preparation=['Isolate from food and recycling.','Insulate battery terminals; never puncture or crush.','Use an approved hazardous-waste drop-off.']
  if(profile==='campus'&&/lab|chemical|biohazard|infectious/i.test(hint)){stream='special';bin='Campus EHS / lab waste collection';preparation=['Do not rinse unknown residues.','Isolate, label and contact your campus EHS team.']}
  const rest=ordered.slice(1).reduce((s,c)=>s+scores[c],0)
  return {category:cat,label:terms[cat][0],confidence,breakdown:ordered.map(c=>({category:c,label:terms[c][0],confidence:c===cat?confidence:(1-confidence)*scores[c]/rest})),source:'browser-multimodal',review_required:!keywords.length,note:'Uncalibrated color/texture + keyword heuristic. Confirm resin labels, contamination and local acceptance. Image-only guesses require review.',fallback_reason:'Server unavailable; your photo was analyzed locally in this browser.',stream,bin,preparation,contamination,profile_note:'Educational profile; city and collection rules vary. Campus rules are illustrative.',evidence:{mean_rgb:vec.slice(0,3),saturation:vec[3],texture:vec[4],keywords}}
}
