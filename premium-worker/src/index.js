// Cloudflare Worker: DIAMOND LOUNGE premium checkout + Stripe webhook.
// Bind STRIPE_SECRET, STRIPE_WEBHOOK_SECRET, FIREBASE_API_KEY, FIREBASE_SERVICE_ACCOUNT_JSON as secrets.
// Add PRICE_SILVER_GIF_PACK (Stripe Price ID) and SITE_URL as vars.
const cors=(origin,env)=>({ "Access-Control-Allow-Origin":origin===env.SITE_URL?origin:env.SITE_URL,"Access-Control-Allow-Headers":"Authorization,Content-Type","Access-Control-Allow-Methods":"POST,OPTIONS","Vary":"Origin"});
const json=(data,status=200,headers={})=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json",...headers}});
async function firebaseUser(token,env){const r=await fetch("https://identitytoolkit.googleapis.com/v1/accounts:lookup?key="+env.FIREBASE_API_KEY,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({idToken:token})});if(!r.ok)throw new Error("Firebase token validation failed");const j=await r.json();const u=j.users?.[0];if(!u||u.localId===undefined)throw new Error("Invalid Firebase user");return {uid:u.localId,email:u.email||"",emailVerified:u.emailVerified===true,providers:(u.providerUserInfo||[]).map(p=>p.providerId)};}
async function stripeRequest(env,path,body){const r=await fetch("https://api.stripe.com/v1/"+path,{method:"POST",headers:{"Authorization":"Bearer "+env.STRIPE_SECRET,"Content-Type":"application/x-www-form-urlencoded"},body});const j=await r.json();if(!r.ok)throw new Error(j.error?.message||"Stripe API error");return j;}
async function checkout(req,env,sku){
const auth=req.headers.get("Authorization")||"";
if(!auth.startsWith("Bearer "))return json({error:"Sign in required"},401);
let user;try{user=await firebaseUser(auth.slice(7),env)}catch{return json({error:"Authentication failed"},401)}
if(!user.email||user.providers.includes("anonymous"))return json({error:"A registered member account is required"},403);
if(user.uid==="NlOxj6tdInP9SMKcYIUtz1MeZ2z2"&&user.email.toLowerCase()==="jeffreygustave1@gmail.com"&&user.emailVerified&&user.providers.includes("google.com"))return json({error:"The owner account already has free access"},409);
const form=new URLSearchParams();form.set("mode","payment");
if(sku==="name-change-pass"){
 form.set("line_items[0][price_data][currency]","usd");
 form.set("line_items[0][price_data][unit_amount]","86");
 form.set("line_items[0][price_data][tax_behavior]","inclusive");
 form.set("line_items[0][price_data][product_data][name]","Diamond Lounge Early Username Change Pass");
 form.set("automatic_tax[enabled]","true");
}else{
 const price=({"customization-collection":env.PRICE_CUSTOMIZATION_COLLECTION,"silver-gif-pack":env.PRICE_SILVER_GIF_PACK,"profile-auras":env.PRICE_PROFILE_AURAS,"avatar-frames":env.PRICE_AVATAR_FRAMES,"nameplate-styles":env.PRICE_NAMEPLATE_STYLES,"profile-badges":env.PRICE_PROFILE_BADGES,"profile-backdrops":env.PRICE_PROFILE_BACKDROPS})[sku];
 if(!price)return json({error:"The selected premium product is not configured"},503);
 form.set("line_items[0][price]",price);form.set("line_items[0][quantity]","1");
}
form.set("success_url",env.SITE_URL+"/dashboard?premium="+sku+"-success");
form.set("cancel_url",env.SITE_URL+"/dashboard?premium=cancelled");
form.set("client_reference_id",user.uid);form.set("metadata[uid]",user.uid);form.set("metadata[sku]",sku);
if(user.email)form.set("customer_email",user.email);
const session=await stripeRequest(env,"checkout/sessions",form);return json({url:session.url});
}
async function verifyStripeSignature(raw,header,secret){const parts=header.split(",").map(x=>x.trim());const ts=parts.find(x=>x.startsWith("t="))?.slice(2);const sigs=parts.filter(x=>x.startsWith("v1=")).map(x=>x.slice(3));if(!ts||!sigs.length)return false;const payload=ts+"."+raw;const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);const digest=await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(payload));const hex=[...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,"0")).join("");return sigs.some(s=>s.length===hex.length&&timingSafeEqual(s,hex));}
function timingSafeEqual(a,b){if(a.length!==b.length)return false;let x=0;for(let i=0;i<a.length;i++)x|=a.charCodeAt(i)^b.charCodeAt(i);return x===0;}
async function googleAccessToken(env){const sa=JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON);const now=Math.floor(Date.now()/1000);const header={alg:"RS256",typ:"JWT"};const claim={iss:sa.client_email,scope:"https://www.googleapis.com/auth/datastore",aud:"https://oauth2.googleapis.com/token",iat:now,exp:now+3600};const enc=o=>btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o)))).replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_");const unsigned=enc(header)+"."+enc(claim);const pk=sa.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,"");const der=Uint8Array.from(atob(pk),c=>c.charCodeAt(0));const key=await crypto.subtle.importKey("pkcs8",der,{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["sign"]);const sig=await crypto.subtle.sign("RSASSA-PKCS1-v1_5",key,new TextEncoder().encode(unsigned));const signed=unsigned+"."+btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_");const res=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion:signed})});if(!res.ok)throw new Error("Service token request failed");return (await res.json()).access_token;}
async function writeEntitlement(env,uid,sku,sessionId){const token=await googleAccessToken(env);const project=env.FIREBASE_PROJECT_ID||"diamond-lounge-7caf6";const fieldsBySku={"customization-collection":"customizationCollection","silver-gif-pack":"silverGifPack","profile-auras":"profileAuras","avatar-frames":"avatarFrames","nameplate-styles":"nameplateStyles","profile-badges":"profileBadges","profile-backdrops":"profileBackdrops","name-change-pass":"nameChangePass"};const field=fieldsBySku[sku];const fields={uid:{stringValue:uid},[field]:{booleanValue:true},lastPurchaseSku:{stringValue:sku},stripeSessionId:{stringValue:sessionId},updatedAt:{timestampValue:new Date().toISOString()}};const mask=["uid",field,"lastPurchaseSku","stripeSessionId","updatedAt"].map(x=>"updateMask.fieldPaths="+encodeURIComponent(x)).join("&");const url="https://firestore.googleapis.com/v1/projects/"+project+"/databases/(default)/documents/premiumEntitlements/"+encodeURIComponent(uid)+"?"+mask;const r=await fetch(url,{method:"PATCH",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({fields})});if(!r.ok)throw new Error("Entitlement write failed: "+await r.text());}

async function firestoreDoc(env,path){
 const token=await googleAccessToken(env),project=env.FIREBASE_PROJECT_ID||"diamond-lounge-7caf6";
 const r=await fetch("https://firestore.googleapis.com/v1/projects/"+project+"/databases/(default)/documents/"+path,{headers:{Authorization:"Bearer "+token}});
 if(r.status===404)return null;if(!r.ok)throw new Error("Could not read profile record");return await r.json();
}
async function patchFirestore(env,path,fields,mask){
 const token=await googleAccessToken(env),project=env.FIREBASE_PROJECT_ID||"diamond-lounge-7caf6";
 const qs=mask.map(x=>"updateMask.fieldPaths="+encodeURIComponent(x)).join("&");
 const r=await fetch("https://firestore.googleapis.com/v1/projects/"+project+"/databases/(default)/documents/"+path+"?"+qs,{method:"PATCH",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({fields})});
 if(!r.ok)throw new Error("Could not update profile record");return await r.json();
}
function addCalendarMonths(date,months){const result=new Date(date),day=result.getDate();result.setDate(1);result.setMonth(result.getMonth()+months);result.setDate(Math.min(day,new Date(result.getFullYear(),result.getMonth()+1,0).getDate()));return result;}
async function changeName(req,env){
 const auth=req.headers.get("Authorization")||"";if(!auth.startsWith("Bearer "))return json({error:"Sign in required"},401);
 let user;try{user=await firebaseUser(auth.slice(7),env)}catch{return json({error:"Authentication failed"},401)}
 if(!user.email||user.providers.includes("anonymous"))return json({error:"A registered member account is required"},403);
 let body={};try{body=await req.json()}catch{return json({error:"Invalid request"},400)}
 const name=String(body.displayName||"").trim().replace(/ +/g," ").slice(0,30);if(name.length<2)return json({error:"Choose a username between 2 and 30 characters."},400);
 const owner=user.uid==="NlOxj6tdInP9SMKcYIUtz1MeZ2z2"&&user.email.toLowerCase()==="jeffreygustave1@gmail.com"&&user.emailVerified&&user.providers.includes("google.com");
 const path="users/"+encodeURIComponent(user.uid),profile=await firestoreDoc(env,path),oldName=profile&&profile.fields&&profile.fields.displayName?profile.fields.displayName.stringValue:"";
 if(name===oldName)return json({changed:false,message:"That is already your username."});
 const storedNext=profile&&profile.fields&&profile.fields.nextFreeNameChangeAt?profile.fields.nextFreeNameChangeAt.timestampValue:null;
 const lastChanged=profile&&profile.fields&&profile.fields.lastNameChangeAt?profile.fields.lastNameChangeAt.timestampValue:null;
 // Recalculate legacy six-month dates from the actual last change using the new 90-day policy.
 const nextAt=lastChanged?addCalendarMonths(new Date(lastChanged),3):(storedNext?new Date(storedNext):null);
 const free=owner||!nextAt||nextAt.getTime()<=Date.now();
 let usedPass=false;
 if(!free){const ent=await firestoreDoc(env,"premiumEntitlements/"+encodeURIComponent(user.uid));if(!ent||!ent.fields||!ent.fields.nameChangePass||ent.fields.nameChangePass.booleanValue!==true)return json({error:"Your next free display-name change is not available yet. Purchase the $0.86 early-change pass to change it now.",nextFreeNameChangeAt:nextAt.toISOString()},403);usedPass=true;}
 const now=new Date(),nextFree=!owner?addCalendarMonths(now,3):null;
 const fields={displayName:{stringValue:name},lastNameChangeAt:{timestampValue:now.toISOString()}},mask=["displayName","lastNameChangeAt"];
 if(nextFree&&!owner){fields.nextFreeNameChangeAt={timestampValue:nextFree.toISOString()};mask.push("nextFreeNameChangeAt");}
 await patchFirestore(env,path,fields,mask);
 const authUpdate=await fetch("https://identitytoolkit.googleapis.com/v1/accounts:update?key="+env.FIREBASE_API_KEY,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({idToken:auth.slice(7),displayName:name,returnSecureToken:false})});
 if(!authUpdate.ok)throw new Error("Username saved, but Firebase Authentication did not update. Please sign in again.");
 if(usedPass)await patchFirestore(env,"premiumEntitlements/"+encodeURIComponent(user.uid),{nameChangePass:{booleanValue:false},nameChangePassUsedAt:{timestampValue:now.toISOString()}},["nameChangePass","nameChangePassUsedAt"]);
 return json({changed:true,nextFreeNameChangeAt:owner?null:nextFree?nextFree.toISOString():null,usedPass});
}
async function webhook(req,env){if(!env.STRIPE_WEBHOOK_SECRET)return json({error:"Webhook secret is not configured"},503);const raw=await req.text();if(!await verifyStripeSignature(raw,req.headers.get("Stripe-Signature")||"",env.STRIPE_WEBHOOK_SECRET))return json({error:"Signature verification failed"},400);const event=JSON.parse(raw);if(["checkout.session.completed","checkout.session.async_payment_succeeded"].includes(event.type)){const s=event.data.object;const sku=s.metadata?.sku;const uid=s.metadata?.uid;if(s.payment_status==="paid"&&uid&&s.client_reference_id===uid&&["silver-gif-pack","customization-collection","profile-auras","avatar-frames","nameplate-styles","profile-badges","profile-backdrops","name-change-pass"].includes(sku)){await writeEntitlement(env,uid,sku,s.id);}}return json({received:true});}
export default {async fetch(req,env){const h=cors(req.headers.get("Origin"),env);if(req.method==="OPTIONS")return new Response(null,{status:204,headers:h});const u=new URL(req.url);try{if(u.pathname==="/checkout/silver-gif-pack"&&req.method==="POST")return await checkout(req,env,"silver-gif-pack").then(r=>new Response(r.body,{status:r.status,headers:{...Object.fromEntries(r.headers),...h}}));if(u.pathname.startsWith("/checkout/")&&req.method==="POST"){const sku=u.pathname.slice("/checkout/".length);if(["customization-collection","profile-auras","avatar-frames","nameplate-styles","profile-badges","profile-backdrops","name-change-pass"].includes(sku))return await checkout(req,env,sku).then(r=>new Response(r.body,{status:r.status,headers:{...Object.fromEntries(r.headers),...h}}));}if(u.pathname==="/profile/change-name"&&req.method==="POST")return await changeName(req,env).then(r=>new Response(r.body,{status:r.status,headers:{...Object.fromEntries(r.headers),...h}}));if(u.pathname==="/webhook/stripe"&&req.method==="POST")return webhook(req,env);return json({error:"Not found"},404,h);}catch(e){return json({error:"Request failed",message:e.message},500,h);}}};
