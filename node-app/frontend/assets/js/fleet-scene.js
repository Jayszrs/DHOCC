import * as THREE from './vendor/three.module.js';
import {createTruck,createDriver,animateCharacter,createAssignmentStand,createFleetGround,createOccRoom,createOccObject,createSelectionMarker,createOccWalker,workstationScreen} from './fleet-models.js';
import {openObjectPreview} from './object-preview.js';
import {createOccActivity} from './occ-activity.js';
import {jakartaClock,roomSchedule,clockText} from './occ-schedule.js';
import {loadStudioCharacters} from './studio-characters.js';

const studioScenes=[...document.querySelectorAll('[data-fleet-scene="lineup"],[data-fleet-scene="occ"]')];
if(studioScenes.length){for(const host of studioScenes)host.dataset.assetsLoading='true';try{await loadStudioCharacters();}finally{for(const host of studioScenes)delete host.dataset.assetsLoading;}}

const number=new Intl.NumberFormat('id-ID',{minimumFractionDigits:2,maximumFractionDigits:2});
const clamp=(value,min,max)=>Math.min(max,Math.max(min,value));
const idOf=(item,index)=>String(item.id??item.unit??index);

for(const container of document.querySelectorAll('[data-fleet-scene]')){
 const canvas=container.querySelector('canvas'),viewport=container.querySelector('.fleet-viewport'),labelLayer=container.querySelector('.scene-labels');
 if(!canvas||!viewport||!labelLayer)continue;
 const fallback=container.querySelector('.scene-fallback'),kind=container.dataset.fleetScene;
 let data;try{data=JSON.parse(container.querySelector('[data-scene-data]')?.textContent||'{}');}catch{if(fallback){fallback.textContent='Data visualisasi belum dapat dibaca. Gunakan daftar detail di bawah.';fallback.hidden=false;}canvas.hidden=true;hideControls();continue;}
 const items=Array.isArray(data.items)?data.items.filter(item=>item&&typeof item==='object'):[];let filteredItems=items;
 function hideControls(){container.dataset.sceneReady='false';const scheduleControls=container.querySelector('.occ-simulation-controls');if(scheduleControls)scheduleControls.hidden=true;for(const button of container.querySelectorAll('button[data-scene-style],[data-scene-reset],[data-scene-page-prev],[data-scene-page-next],.scene-view-tools button'))button.hidden=true;}
 let renderer;try{renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'low-power'});}catch{canvas.hidden=true;hideControls();if(fallback)fallback.hidden=false;continue;}
 renderer.setPixelRatio(Math.min(2.5,Math.max(1.5,(devicePixelRatio||1)*1.4)));renderer.setClearColor(0xffffff,0);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.0;
 const scene=new THREE.Scene(),camera=new THREE.OrthographicCamera(-20,20,14,-14,.1,150),vector=new THREE.Vector3(),raycaster=new THREE.Raycaster();camera.up.set(0,1,0);
 const ambient=new THREE.HemisphereLight(0xf5f7f2,0x989a91,2.3);scene.add(ambient);const key=new THREE.DirectionalLight(0xffedcf,3);key.position.set(8,17,11);scene.add(key);const fill=new THREE.DirectionalLight(0xd9e4e6,.8);fill.position.set(-9,8,-3);scene.add(fill);
 const content=new THREE.Group();scene.add(content);let roomModel=null,pickEntries=[],activity=null;let roomMinute=480,roomNow=false,roomState=null,agendaSignature='';
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');let paused=reduced.matches,visible=true,contextLost=false,raf=0,lastFrame=0,elapsed=0,width=1,height=1,perPage=12,page=0,entries=[],selectedId=String(data.selectedId??''),pixel=container.dataset.sceneStyle!=='smooth';
 let yaw=.38,pitch=.82,zoom=1,target=new THREE.Vector3(0,.5,0),targetGoal=target.clone(),zoomGoal=1,halfHeight=14,dragging=false,dragMoved=false,pointerStart=null;
 const defaults={yaw:kind==='occ'?.42:.38,pitch:kind==='occ'?.69:.82};
 const initialClock=jakartaClock();
 const previewMeeting=(data.meetings||[]).find(meeting=>String(meeting.id)===String(data.meetingPreview));
 roomNow=kind==='occ'&&!previewMeeting&&data.roomDay===initialClock.day;
 roomMinute=previewMeeting?jakartaClock(new Date(previewMeeting.start_at)).minute:roomNow?initialClock.minute:480;
 function setRoomMinute(value){roomNow=false;roomMinute=clamp(value,0,1439);roomState=null;update();}
 container.querySelector('[data-room-time]')?.addEventListener('input',event=>{const [h,m]=event.target.value.split(':').map(Number);if(Number.isFinite(h)&&Number.isFinite(m))setRoomMinute(h*60+m);});
 container.querySelector('[data-room-now]')?.addEventListener('click',()=>{const now=jakartaClock();if(now.day!==data.roomDay){location.href='/occ-dashboard?'+new URLSearchParams({meeting_date:now.day});return;}roomNow=true;roomMinute=now.minute;roomState=null;update();});
 for(const button of container.querySelectorAll('[data-room-preset]'))button.addEventListener('click',()=>setRoomMinute(Number(button.dataset.roomPreset)));
 container.closest('.occ-page')?.addEventListener('click',event=>{
  const link=event.target.closest('[data-room-preview-meeting]');
  if(!link||link.dataset.roomPreviewDay!==data.roomDay||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
  const meeting=(data.meetings||[]).find(m=>String(m.id)===link.dataset.roomPreviewMeeting);
  if(meeting){event.preventDefault();setRoomMinute(jakartaClock(new Date(meeting.start_at)).minute);container.scrollIntoView({behavior:reduced.matches?'instant':'smooth',block:'start'});}
 });
 function updateRoom(dt=0){if(kind!=='occ'||!activity)return;if(roomNow)roomMinute=jakartaClock().minute;roomState=roomSchedule(data.roomDay,roomMinute,data.meetings||[]);const positions=activity.update(elapsed,dt,roomState,reduced.matches);for(const entry of pickEntries){if(!entry.object.person)continue;const pose=positions.get(entry.object.person.seat);if(pose){entry.proxy.visible=pose.visible;entry.proxy.userData.pickable=pose.visible;entry.proxy.position.set(pose.position[0],1.35,pose.position[2]);entry.object.position=[pose.position[0],1.35,pose.position[2]];}}
  container.dataset.roomActivity=roomState.activity;container.dataset.roomComputer=roomState.computer;container.dataset.roomPeriod=roomState.period;
  const signature=[roomMinute,roomState.activity,roomNow].join(':');if(signature===agendaSignature)return;agendaSignature=signature;
  const period=container.querySelector('[data-room-period]');period.textContent=({morning:'Pagi',day:'Siang',evening:'Sore',night:'Malam'})[roomState.period];container.querySelector('[data-room-activity]').textContent=(roomNow?'Waktu sekarang · ':'Pratinjau · ')+roomState.label;container.querySelector('[data-room-time]').value=clockText(roomMinute).replace('.',':');
  for(const button of container.querySelectorAll('[data-room-preset]'))button.setAttribute('aria-pressed',String(!roomNow&&Number(button.dataset.roomPreset)===roomMinute));
  const meeting=roomState.active||roomState.upcoming,link=container.querySelector('[data-room-meeting-link]');container.querySelector('[data-room-agenda-label]').textContent=roomState.active?'Meeting terjadwal':meeting?'Meeting berikutnya':'Agenda ruang';container.querySelector('[data-room-agenda-title]').textContent=meeting?.title||'Belum ada meeting terjadwal';container.querySelector('[data-room-agenda-time]').textContent=meeting?jakartaClock(new Date(meeting.start_at)).day+' · '+clockText(jakartaClock(new Date(meeting.start_at)).minute)+'–'+clockText(jakartaClock(new Date(meeting.end_at)).minute)+' WIB':'';link.hidden=!meeting?.meeting_url;if(meeting?.meeting_url)link.href=meeting.meeting_url;
 }

 const prev=container.querySelector('[data-scene-page-prev]'),next=container.querySelector('[data-scene-page-next]'),pageLabel=container.querySelector('[data-scene-page-label]'),reset=container.querySelector('[data-scene-reset]');
 const viewTools=document.createElement('div');viewTools.className='scene-view-tools';viewTools.setAttribute('role','group');viewTools.setAttribute('aria-label','Tampilan visual 3D');viewport.append(viewTools);
 const viewButton=(text,label,handler)=>{const b=document.createElement('button');b.type='button';b.className='subtle-button';b.textContent=text;b.setAttribute('aria-label',label);b.addEventListener('click',handler);viewTools.append(b);return b;};
 function setZoom(value){zoom=zoomGoal=clamp(value,.3,4.5);draw();}
 viewport.addEventListener('wheel',event=>{if(event.target.closest('select,input'))return;event.preventDefault();const delta=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?height:1);setZoom(zoomGoal*Math.exp(-clamp(delta,-600,600)*.0015));},{passive:false,capture:true});
 viewButton('−','Perkecil visual 3D',()=>setZoom(zoom/1.2));viewButton('+','Perbesar visual 3D',()=>setZoom(zoom*1.2));viewButton('Reset','Atur ulang visual 3D',resetCamera);
 const fullscreen=viewButton('Layar penuh','Layar penuh visual 3D',async()=>{if(document.fullscreenElement===viewport)await document.exitFullscreen();else if(viewport.classList.contains('is-scene-expanded'))viewport.classList.remove('is-scene-expanded');else try{await viewport.requestFullscreen();}catch{viewport.classList.add('is-scene-expanded');}syncFullscreen();});function syncFullscreen(){fullscreen.textContent=document.fullscreenElement===viewport||viewport.classList.contains('is-scene-expanded')?'Kecilkan':'Layar penuh';}document.addEventListener('fullscreenchange',syncFullscreen);document.addEventListener('keydown',event=>{if(event.key==='Escape'&&viewport.classList.contains('is-scene-expanded')){viewport.classList.remove('is-scene-expanded');syncFullscreen();}});
 const emptyMessage=viewport.querySelector('.scene-empty')||document.createElement('p');if(!emptyMessage.parentElement){emptyMessage.className='scene-empty';emptyMessage.textContent='Tidak ada unit berdata pada pilihan ini.';emptyMessage.hidden=true;viewport.append(emptyMessage);}
 function syncControls(){const pages=Math.max(1,Math.ceil(filteredItems.length/perPage));if(prev){prev.disabled=page===0;prev.hidden=kind==='occ';}if(next){next.disabled=page>=pages-1;next.hidden=kind==='occ';}if(pageLabel){pageLabel.hidden=kind==='occ';pageLabel.textContent=filteredItems.length?`${page*perPage+1}–${Math.min((page+1)*perPage,filteredItems.length)} dari ${filteredItems.length} ${kind==='speed'?'DT':'unit'}`:'Tidak ada data pada tanggal ini';}emptyMessage.hidden=kind==='occ'||filteredItems.length>0;}
 function updateCamera(){const distance=44;camera.position.set(target.x+Math.sin(yaw)*Math.cos(pitch)*distance,target.y+Math.sin(pitch)*distance,target.z+Math.cos(yaw)*Math.cos(pitch)*distance);camera.lookAt(target);const aspect=width/height;camera.left=-halfHeight*aspect/zoom;camera.right=halfHeight*aspect/zoom;camera.top=halfHeight/zoom;camera.bottom=-halfHeight/zoom;camera.updateProjectionMatrix();}
 function projectLabels(){
  const occupied=[];
  for(const entry of entries){vector.copy(entry.anchor);if(entry.model)vector.add(entry.model.position);vector.project(camera);const rawX=(vector.x*.5+.5)*width,rawY=(-vector.y*.5+.5)*height,element=entry.label;const x=clamp(rawX,Math.min(90,width/3),Math.max(width-90,width*2/3));let y=rawY;const labelWidth=entry.labelWidth||140,labelHeight=entry.labelHeight||55;
   for(const placed of occupied)if(Math.abs(x-placed.x)<(labelWidth+placed.w)/2+5&&Math.abs(y-placed.y)<Math.max(labelHeight,placed.h)+4)y=placed.y-Math.max(labelHeight,placed.h)-6;
   y=Math.max(labelHeight+8,y);
   element.hidden=vector.z< -1||vector.z>1||rawX< -60||rawX>width+60||rawY< -30||rawY>height+labelHeight;
   if(!element.hidden){element.style.left=`${Math.round(x)}px`;element.style.top=`${Math.round(y)}px`;element.style.zIndex=entry.id===selectedId?'4':'2';occupied.push({x,y,w:labelWidth,h:labelHeight});}
  }
 }
 function draw(){if(contextLost)return;updateCamera();renderer.render(scene,camera);projectLabels();container.dataset.sceneZoom=zoom.toFixed(2);}
 function assignmentPreview(item){const model=new THREE.Group(),hasTruck=String(item.unit||'').toUpperCase().startsWith('DT');if(hasTruck){const truck=createTruck(item.unit);truck.scale.setScalar(.8);truck.position.set(-.4,0,-.25);model.add(truck);}else model.add(createAssignmentStand());const driver=createDriver(true);driver.scale.setScalar(.85);driver.position.set(hasTruck?2.6:0,hasTruck?0:.18,hasTruck?1.1:.3);model.add(driver);return model;}
 function select(entry){selectedId=entry.id;container.dataset.selectedId=selectedId;for(const item of entries){const active=item.id===selectedId;item.label.classList.toggle('is-selected',active);item.label.setAttribute('aria-pressed',String(active));if(item.marker)item.marker.visible=active;}container.dispatchEvent(new CustomEvent('fleet-select',{bubbles:true,detail:{id:entry.item.category||entry.id,item:entry.item}}));
  if(kind==='occ'){
   const object=entry.object,person=object?.person?((data.team||[]).find(p=>p.seat===object.person.seat)||object.person):null,category=object?.category||entry.id,assets=(data.assets||[]).filter(a=>a.group===category),patterns={'table-mic':/mic/i,kandao:/kandao/i,ptz:/ptz/i,speaker:/speaker/i,'video-wall':/video|tron/i,desk:/workstation|pc /i};const pattern=patterns[object?.type],matching=object?.assetReference?assets.filter(a=>a.asset_code===object.assetReference):pattern?assets.filter(a=>pattern.test([a.name,a.brand,a.model].join(' '))):assets;
   const rows=[['Objek',object?.name||entry.item.name],['Penempatan',({meeting:'Area meja rapat',workstation:'Area workstation'})[object?.zone]||'Ruang OCC JHO'],['Tanggal pemeriksaan',data.date],['Acuan model','Susunan ruang sesuai foto dan arahan; posisi ilustratif']];
   if(person){rows.length=0;if(person.nik)rows.push(['NIK',person.nik]);rows.push(['Status profil',person.work_status||'Belum diperbarui'],['Bio',person.bio||'Bio belum ditambahkan'],['Nomor tempat duduk',String(person.seat)],['Karakter','Ilustrasi; bukan foto atau presensi otomatis']);}
   if(category==='furniture')rows.push(['Inventaris','Ruang / furnitur ilustratif; tidak dihitung sebagai perangkat tambahan pada spreadsheet']);
   else if(category!=='team'&&matching.length)for(const asset of matching)rows.push([asset.name,[asset.asset_code,asset.brand,asset.model,asset.qty?`${asset.qty} unit`:'',asset.availability].filter(Boolean).join(' · ')]);
   else if(category!=='team')rows.push(['Inventaris','Belum ada baris aset yang cocok pada sumber']);
   const roomMeeting=['video-wall','meeting-table'].includes(object?.type)?roomState?.active||roomState?.upcoming:null;if(roomMeeting)rows.push(['Meeting',roomMeeting.title],['Jadwal',jakartaClock(new Date(roomMeeting.start_at)).day+' · '+clockText(jakartaClock(new Date(roomMeeting.start_at)).minute)+'–'+clockText(jakartaClock(new Date(roomMeeting.end_at)).minute)+' WIB']);
   const model=person&&roomState?.activity==='break'?createOccWalker(person.seat):object?createOccObject(object.previewType||object.type):roomModel.clone(true);if(object?.type==='video-wall'&&activity)model.traverse(node=>{if(node.userData.displaySurface)node.material=activity.screenMaterial;});if(object?.type==='desk'){const occupied=(data.team||[]).some(p=>p.desk===object.id),power=occupied?roomState?.computer||'off':'off';model.traverse(node=>{if(node.userData.monitorScreen)node.material=workstationScreen(power);});rows.push(['Layar dalam simulasi',({on:'Menyala',idle:'Redup saat istirahat',off:'Mati'})[power]]);}openObjectPreview({title:object?.name||entry.item.name,subtitle:'OCC Jakarta Head Office',model,rows,profile:person,hrefLabel:person?'Edit profil tim':roomMeeting?.meeting_url?'Buka link meeting':'Buka detail data',href:person?person.href||'':roomMeeting?.meeting_url?roomMeeting.meeting_url:['furniture','team'].includes(category)?'':'/occ-assets?'+new URLSearchParams({group:category})});
   if(object){targetGoal.set(...object.position);target.copy(targetGoal);zoom=zoomGoal=1.8;}
  }else{
   targetGoal.copy(entry.model.position).add(new THREE.Vector3(0,.8,0));target.copy(targetGoal);zoom=zoomGoal=1.6;
   openObjectPreview({title:entry.item.unit||entry.item.name,subtitle:entry.item.name||'Penugasan DH Line Up',model:assignmentPreview(entry.item),rows:[['Tanggal',data.date],['Driver',entry.item.name||'Belum terdata'],['Unit',entry.item.unit||'Belum terdata'],['Perlu dilengkapi',(entry.item.missing||[]).join(' · ')||'Tidak ada'],...(entry.item.assignments||[]).map(a=>['Penugasan '+(a.shift||'Belum ditentukan'),a.name+' · '+a.missing.join(' · ')])],href:entry.item.href});
  }draw();}
 function createLabel(item,id){
  const button=document.createElement('button');button.type='button';button.className='scene-unit-label';button.dataset.sceneItemId=id;button.setAttribute('aria-pressed',String(id===selectedId));button.classList.toggle('is-selected',id===selectedId);
  const title=document.createElement('span');title.className='scene-label-unit';title.textContent=kind==='occ'?String(item.name||id):String(item.unit||'Unit belum diisi');button.append(title);
  if(kind==='speed'){const value=document.createElement('span');value.className='scene-label-value';const average=item.average===null||item.average===undefined?null:Number(item.average);value.textContent=average===null||!Number.isFinite(average)?'Tidak ada catatan':`${number.format(average)} km/jam`;button.append(value);button.setAttribute('aria-label',`${item.unit||'Unit'}, rata-rata semua ${value.textContent}`);}
  else if(kind==='lineup'){const name=document.createElement('span');name.className='scene-label-name';name.textContent=String(item.name||'Nama belum diisi');button.append(name);const missing=Array.isArray(item.missing)?item.missing:[];if(missing.length){const status=document.createElement('span');status.className='scene-label-missing';status.textContent=missing.join(' · ');button.append(status);}button.setAttribute('aria-label',`${item.name||'Nama belum diisi'}, ${item.unit||'Unit belum diisi'}${missing.length?', belum lengkap: '+missing.join(', '):''}`);}
  else if(item.count!==undefined){const value=document.createElement('span');value.className='scene-label-value';value.textContent=`${item.visualCount??item.count} ${item.visualUnit||item.unitLabel||'unit'}`;button.append(value);}
  button.title=button.getAttribute('aria-label')||button.textContent;labelLayer.append(button);return button;
 }
 function rebuild(){
  if(contextLost)return;
  activity?.dispose();activity=null;agendaSignature='';
  while(content.children.length)content.remove(content.children[0]);labelLayer.replaceChildren();entries=[];pickEntries=[];
  defaults.yaw=kind==='occ'?.42:perPage===4?.1:.38;defaults.pitch=kind==='occ'?.69:perPage===4?.93:.82;
  if(kind==='occ'){
   roomModel=createOccRoom(pixel);content.add(roomModel);const aspect=width/height;halfHeight=Math.max(13,16.9/Math.max(aspect,.35));targetGoal.set(0,1.7,0);target.copy(targetGoal);
   const positions=roomModel.userData.hotspotAnchors||{};const categories=Array.isArray(data.categories)?data.categories:items;
   for(const[i,item]of categories.entries()){const id=idOf(item,i),position=positions[id];if(!position)continue;const label=createLabel(item,id),entry={id,item,label,anchor:new THREE.Vector3(...position)};label.addEventListener('click',()=>select(entry));entries.push(entry);}
   for(const object of roomModel.userData.objects||[]){const proxy=new THREE.Mesh(new THREE.BoxGeometry(...object.size),new THREE.MeshBasicMaterial({visible:false}));proxy.position.set(...object.position);proxy.userData.objectId=object.id;content.add(proxy);pickEntries.push({id:object.id,item:{name:object.name,category:object.category},object,proxy});}
   const picker=container.querySelector('[data-occ-object-picker]');if(picker){picker.replaceChildren(new Option('Pilih meja, kursi, kamera atau perangkat…',''));for(const entry of pickEntries)picker.add(new Option(entry.object.name,entry.id));}
   activity=createOccActivity(roomModel,{viewport,lights:{ambient,key,fill},team:data.team||roomModel.userData.team});
   container.dataset.pickableObjects=String(pickEntries.length);
   const teamIndex=container.closest('.occ-page')?.querySelector('[data-occ-team]');if(teamIndex){teamIndex.replaceChildren();for(const person of roomModel.userData.team||[]){const button=document.createElement('button');button.type='button';button.className='occ-team-person';const number=document.createElement('b'),identity=document.createElement('span'),name=document.createElement('strong'),detail=document.createElement('small');number.textContent=person.seat;name.textContent=person.name;const profile=(data.team||[]).find(p=>p.seat===person.seat);detail.textContent=[profile?.nik,person.role].filter(Boolean).join(' · ');identity.append(name,detail);button.append(number,identity);button.addEventListener('click',()=>{const entry=pickEntries.find(e=>e.id==='team-'+person.seat);if(entry)select(entry);});teamIndex.append(button);}}

  }else{
   const slice=filteredItems.slice(page*perPage,(page+1)*perPage),cols=perPage===4?2:Math.min(4,Math.max(1,slice.length)),rows=Math.max(1,Math.ceil(slice.length/cols));if(slice.length)content.add(createFleetGround(cols,rows,kind));const aspect=width/height,spanX=cols*7.7+2,spanZ=rows*6.9+3,projectedWidth=spanX*Math.cos(defaults.yaw)+spanZ*Math.sin(defaults.yaw);halfHeight=Math.max(6.7,(spanZ*Math.sin(defaults.pitch)+5)/2,projectedWidth/(2*Math.max(.5,aspect)))*1.04;targetGoal.set(0,.8,0);target.copy(targetGoal);
   for(const[i,item]of slice.entries()){const id=idOf(item,page*perPage+i),x=(i%cols-(cols-1)/2)*7.7,z=(Math.floor(i/cols)-(rows-1)/2)*6.9,model=new THREE.Group(),hasTruck=kind==='speed'||String(item.unit||'').trim().toUpperCase().startsWith('DT'),truck=hasTruck?createTruck(item.unit):null;model.position.set(x,.015,z);if(truck){truck.scale.setScalar(kind==='lineup'?.8:.83);model.add(truck);model.userData.wheels=truck.userData.wheels;}else model.add(createAssignmentStand());content.add(model);
    if(kind==='lineup'){if(truck)truck.position.set(-.4,0,-.25);const driver=createDriver(true);driver.scale.setScalar(.85);driver.position.set(hasTruck?2.6:0,hasTruck?0:.18,hasTruck?1.1:.3);driver.rotation.y=.2;model.add(driver);model.userData.driver=driver;}
    const marker=createSelectionMarker(2.75);marker.position.set(x,.045,z);marker.scale.set(1,.68,1);marker.visible=id===selectedId;content.add(marker);const label=createLabel(item,id),entry={id,item,model,label,marker,originX:x,anchor:new THREE.Vector3(0,kind==='lineup'?3.65:3.05,0)};label.addEventListener('click',()=>select(entry));entries.push(entry);
   }
  }
  for(const entry of entries){entry.labelWidth=entry.label.offsetWidth;entry.labelHeight=entry.label.offsetHeight;}
  zoom=zoomGoal=1;yaw=defaults.yaw;pitch=defaults.pitch;syncControls();updateRoom();draw();container.dataset.sceneReady='true';
 }
 function tick(time){raf=0;if(paused||!visible||document.hidden||contextLost)return;if(lastFrame&&time-lastFrame<1000/30){raf=requestAnimationFrame(tick);return;}const dt=lastFrame?Math.min((time-lastFrame)/1000,.08):0;lastFrame=time;elapsed+=dt;target.lerp(targetGoal,Math.min(1,dt*8));zoom+=(zoomGoal-zoom)*Math.min(1,dt*8);
  if(kind==='speed')for(const[index,entry]of entries.entries()){const speed=Number(entry.item.moving_average??entry.item.average)||0,rate=clamp(speed/14,0,3);for(const wheel of entry.model.userData.wheels||[])wheel.rotation.z-=dt*rate*1.5;entry.model.position.y=.015+(rate>0?Math.sin(elapsed*6+index)*.009:0);entry.model.position.x=entry.originX+(rate>0?Math.sin(elapsed*.65+index)*.13:0);}
  if(kind==='lineup')for(const[index,entry]of entries.entries()){const driver=entry.model.userData.driver;animateCharacter(driver,elapsed,index);}
  if(kind==='occ')updateRoom(dt);
  draw();raf=requestAnimationFrame(tick);
 }
 function update(){if(contextLost)return;cancelAnimationFrame(raf);lastFrame=0;syncControls();updateRoom();draw();if((kind==='occ'||filteredItems.length)&&!paused&&visible&&!document.hidden)raf=requestAnimationFrame(tick);}
 function resetCamera(){targetGoal.set(0,kind==='occ'?1.7:.8,0);target.copy(targetGoal);yaw=defaults.yaw;pitch=defaults.pitch;zoom=zoomGoal=1;draw();}
 function changePage(delta){const pages=Math.max(1,Math.ceil(filteredItems.length/perPage)),nextPage=clamp(page+delta,0,pages-1);if(nextPage===page)return;page=nextPage;rebuild();update();container.dispatchEvent(new CustomEvent('fleet-page',{bubbles:true,detail:{page,pageSize:perPage}}));}
 prev?.addEventListener('click',()=>changePage(-1));next?.addEventListener('click',()=>changePage(1));reset?.addEventListener('click',resetCamera);
 container.querySelector('[data-occ-object-picker]')?.addEventListener('change',event=>{const entry=pickEntries.find(e=>e.id===event.target.value);if(entry)select(entry);event.target.value='';});
 container.addEventListener('fleet-filter',event=>{if(kind==='occ')return;const ids=new Set((event.detail?.ids||[]).map(String));filteredItems=items.filter((item,i)=>ids.has(idOf(item,i)));page=0;rebuild();update();});
 container.addEventListener('fleet-focus',event=>{const id=String(event.detail?.id??''),index=filteredItems.findIndex((item,i)=>idOf(item,i)===id);if(kind!=='occ'&&index>=0&&Math.floor(index/perPage)!==page){page=Math.floor(index/perPage);rebuild();}const entry=entries.find(item=>item.id===id);if(!entry)return;select(entry);if(event.detail?.zoom!==false&&entry.model){targetGoal.copy(entry.model.position).add(new THREE.Vector3(0,.8,0));zoomGoal=1.6;if(paused||reduced.matches){target.copy(targetGoal);zoom=zoomGoal;draw();}}});
 for(const control of container.querySelectorAll('button[data-scene-style]'))control.addEventListener('click',()=>{pixel=control.dataset.sceneStyle!=='smooth';container.dataset.sceneStyle=pixel?'pixel':'smooth';for(const other of container.querySelectorAll('button[data-scene-style]'))other.setAttribute('aria-pressed',String(other===control));rebuild();update();});
 canvas.style.touchAction='pan-y';canvas.style.cursor='grab';canvas.addEventListener('pointerdown',event=>{if(event.button!==0)return;pointerStart={x:event.clientX,y:event.clientY,yaw,pitch};dragging=true;dragMoved=false;canvas.setPointerCapture(event.pointerId);});
 canvas.addEventListener('pointermove',event=>{if(!dragging||!pointerStart)return;const dx=event.clientX-pointerStart.x,dy=event.clientY-pointerStart.y;if(Math.abs(dx)+Math.abs(dy)>6)dragMoved=true;if(!dragMoved)return;yaw=clamp(pointerStart.yaw-dx*.005,defaults.yaw-.65,defaults.yaw+.65);pitch=clamp(pointerStart.pitch+dy*.003,.48,1.15);canvas.style.cursor='grabbing';draw();});
 canvas.addEventListener('pointerup',event=>{if(!dragging)return;dragging=false;canvas.style.cursor='grab';if(canvas.hasPointerCapture(event.pointerId))canvas.releasePointerCapture(event.pointerId);if(!dragMoved){const rect=canvas.getBoundingClientRect();raycaster.setFromCamera(new THREE.Vector2((event.clientX-rect.left)/rect.width*2-1,-(event.clientY-rect.top)/rect.height*2+1),camera);if(kind==='occ'){const hits=raycaster.intersectObjects(pickEntries.filter(e=>e.proxy.userData.pickable!==false).map(e=>e.proxy),false);if(hits.length){const entry=pickEntries.find(e=>e.proxy===hits[0].object);if(entry)select(entry);}}else{const hits=raycaster.intersectObjects(entries.flatMap(item=>item.model?[item.model]:[]),true);if(hits.length){let object=hits[0].object;while(object&&object.parent!==content)object=object.parent;const entry=entries.find(item=>item.model===object);if(entry)select(entry);}}}});
 canvas.addEventListener('pointercancel',()=>{dragging=false;pointerStart=null;canvas.style.cursor='grab';});
 canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();contextLost=true;hideControls();cancelAnimationFrame(raf);canvas.hidden=true;labelLayer.hidden=true;if(fallback)fallback.hidden=false;});
 reduced.addEventListener('change',()=>{paused=reduced.matches;update();});document.addEventListener('visibilitychange',update);new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;update();},{rootMargin:'80px'}).observe(viewport);
 new ResizeObserver(([entry])=>{const box=entry.contentRect;if(contextLost||!box.width||!box.height)return;const nextSize=box.width<650?4:12,changed=nextSize!==perPage||width!==box.width||height!==box.height,firstIndex=page*perPage;width=box.width;height=box.height;perPage=nextSize;page=Math.floor(firstIndex/perPage);renderer.setPixelRatio(Math.min(2.5,Math.max(1.5,(devicePixelRatio||1)*1.4),Math.sqrt(2400000/(width*height))));renderer.setSize(width,height,false);if(changed||!entries.length)rebuild();else draw();update();}).observe(viewport);
 document.fonts?.ready.then(()=>{for(const entry of entries){entry.labelWidth=entry.label.offsetWidth;entry.labelHeight=entry.label.offsetHeight;}draw();});syncControls();
}
