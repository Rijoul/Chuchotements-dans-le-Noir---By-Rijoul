
// Séquence d'ouverture Rijoul Production (affichée à chaque chargement).
(() => {
  const intro = document.querySelector("#production-intro");
  const skip = document.querySelector("#production-skip");
  if (!intro) return;
  let closed = false;
  const closeIntro = () => {
    if (closed) return;
    closed = true;
    intro.classList.add("is-leaving");
    window.setTimeout(() => { intro.hidden = true; intro.remove(); }, 600);
  };
  skip?.addEventListener("click", closeIntro);
  window.setTimeout(closeIntro, 4200);
})();

import {
  createLobby, joinLobby, subscribeToPublicLobbies,
  subscribeToLobby, leaveLobby, deleteHostedLobby,
  expireSoloLobby, clearStalePlayerRoom, getCurrentPlayerId, startLobbyGame,
  createOrJoinReplayLobby
} from "./lobbies.js";
import { playerReady, recreateAnonymousAccount } from "./firebase.js";
import { prepareAccountReset } from "./lobbies.js";
import { createLabyrinthGame3D } from "./game3d/engine.js";

const settingsDialog = document.querySelector("#settings-dialog");
const openSettingsButton = document.querySelector("#open-settings");
const closeSettingsButton = document.querySelector("#close-settings");
const resetAccountButton = document.querySelector("#reset-account");
const settingsNote = document.querySelector("#settings-note");
const createButton = document.querySelector("#create-lobby");
const refreshButton = document.querySelector("#refresh-lobbies");
const joinPrivateButton = document.querySelector("#join-private");
const dialog = document.querySelector("#lobby-dialog");
const form = dialog.querySelector("form");
const note = document.querySelector("#dialog-note");
const lobbyList = document.querySelector("#lobby-list");
const playerNameInput = document.querySelector("#player-name");
const privateCheckbox = document.querySelector("#private-lobby");

const activeRoom = document.querySelector("#active-room");
const heroSection = document.querySelector("#hero-section");
const gameScreen = document.querySelector("#game-screen");
const gameCanvas = document.querySelector("#game-canvas");
const game3dContainer = document.querySelector("#game3d-container");
const flashlightToggle = document.querySelector("#flashlight-toggle");
const fullscreenToggle = document.querySelector("#fullscreen-toggle");
const flashlightKeyHint = document.querySelector("#key-hint-flashlight");
const echoKeyHint = document.querySelector("#key-hint-echo");
const objectiveStatus=document.querySelector("#game-objective-status");
const conditionStatus=document.querySelector("#game-player-condition");
const sleepButton=document.querySelector("#sleep-player");
const wakeButton=document.querySelector("#wake-player");
const codeEntry=document.querySelector("#exit-code-entry");
const codeInput=document.querySelector("#exit-code-input");
const codeSubmit=document.querySelector("#submit-exit-code");
const codeClose=document.querySelector("#close-exit-code");
const keypadInteractButton=document.querySelector("#use-exit-keypad");
const desktopInteractHint=document.querySelector("#desktop-interact-hint");
let codePanelOpen=false;
let game3d = null;
let flashlightEnabled = true;
const gamePlayerCount = document.querySelector("#game-player-count");
const exitGameButton = document.querySelector("#exit-game");
const publicPanel = document.querySelector("#public-lobbies-panel");
const roomStatus = document.querySelector("#room-status");
const roomDescription = document.querySelector("#room-description");
const roomHost = document.querySelector("#room-host");
const roomCount = document.querySelector("#room-count");
const roomCodeWrap = document.querySelector("#room-code-wrap");
const roomCode = document.querySelector("#room-code");
const leaveRoomButton = document.querySelector("#leave-room");
const deleteRoomButton = document.querySelector("#delete-room");
const startGameButton = document.querySelector("#start-game");
let creatureUid = null;
let rouletteLobbyId = null;
const lobbyPlayerSlots = document.querySelector("#lobby-player-slots");
const lobbySceneName = document.querySelector("#lobby-scene-name");
const lobbySceneCode = document.querySelector("#lobby-scene-code");
const lobbyReadyCount = document.querySelector("#lobby-ready-count");

let unsubscribeLobbies = null;
let unsubscribeRoom = null;
let activeLobbyId = null;
let leavingRoom = false;
let deletingRoom = false;
let soloExpiryTimer = null;
let gameFrame = null;
let gameLastFrame = 0;
let activeGameLobbyId = null;
let gameEscaped = false;


const footstepSoundButton = document.querySelector("#footstep-sound");
const creatureEchoButton = document.querySelector("#creature-echo");
const touchSprintToggle = document.querySelector("#touch-sprint-toggle");
let touchSprintEnabled = false;
let echoCooldownTimer = null;
let lastCreatureStep = 0;
const remoteSoundTimes = new Map();
const footstepVolume = document.querySelector("#footstep-volume");
let audioContext = null, footstepNoiseBuffer = null, footstepEnabled = true, lastStepTime = 0;
function unlockGameAudio(){
 const AudioCtor=window.AudioContext||window.webkitAudioContext;if(!AudioCtor)return;
 if(!audioContext)audioContext=new AudioCtor();
 if(audioContext.state==="suspended")audioContext.resume().catch(()=>{});
 if(!footstepNoiseBuffer){const n=Math.floor(audioContext.sampleRate*.2);footstepNoiseBuffer=audioContext.createBuffer(1,n,audioContext.sampleRate);const d=footstepNoiseBuffer.getChannelData(0);for(let i=0;i<n;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/n,2);}
}
function playFootstep(){
 if(!footstepEnabled||!audioContext||audioContext.state!=="running")return;
 const t=audioContext.currentTime,vol=Math.max(0,Number(footstepVolume?.value??55)/100)*.22;
 const src=audioContext.createBufferSource(),filter=audioContext.createBiquadFilter(),gain=audioContext.createGain();
 src.buffer=footstepNoiseBuffer;filter.type="lowpass";filter.frequency.value=550+Math.random()*450;
 gain.gain.setValueAtTime(vol*(.35+Math.random()*.2),t);gain.gain.exponentialRampToValueAtTime(.001,t+.16);
 src.connect(filter);filter.connect(gain);gain.connect(audioContext.destination);src.start(t);src.stop(t+.17);
 const osc=audioContext.createOscillator(),body=audioContext.createGain();osc.type="sine";osc.frequency.setValueAtTime(90+Math.random()*25,t);osc.frequency.exponentialRampToValueAtTime(45,t+.1);body.gain.setValueAtTime(vol*.3,t);body.gain.exponentialRampToValueAtTime(.001,t+.12);osc.connect(body);body.connect(audioContext.destination);osc.start(t);osc.stop(t+.13);
}
function updateFootsteps(timestamp,moving){
 if(!moving||gameEscaped){lastStepTime=0;lastCreatureStep=0;return;}
 const interval=realtimeUid===creatureUid?330:460;
 if(!lastStepTime||timestamp-lastStepTime>interval){
  playFootstep();
  if(realtimeUid===creatureUid&&timestamp-lastCreatureStep>470){game3d?.emitFootstep();lastCreatureStep=timestamp;}
  lastStepTime=timestamp;
 }
}
function playAcousticTone(distance=0,relative=0,kind="echo",occlusion=1){
 if(!audioContext||audioContext.state!=="running")return;
 const t=audioContext.currentTime;
 const attenuation=Math.max(0,1-distance/(kind==="echo"?42:24));
 const gain=audioContext.createGain(),osc=audioContext.createOscillator();
 const panner=audioContext.createStereoPanner?audioContext.createStereoPanner():null;
 const muffler=audioContext.createBiquadFilter();
 const wallFactor=Math.max(.08,Math.min(1,occlusion));
 const volume=(kind==="echo"?.24:.15)*attenuation*attenuation*wallFactor;
 osc.type=kind==="echo"?"sine":"triangle";
 osc.frequency.setValueAtTime(kind==="echo"?180:72,t);
 osc.frequency.exponentialRampToValueAtTime(kind==="echo"?680:48,t+(kind==="echo"?.48:.12));
 muffler.type="lowpass";
 muffler.frequency.setTargetAtTime(650+wallFactor*3200,t,.035);
 gain.gain.setValueAtTime(Math.max(.001,volume),t);
 gain.gain.exponentialRampToValueAtTime(.001,t+(kind==="echo"?.62:.16));
 osc.connect(muffler);muffler.connect(gain);
 if(panner){panner.pan.value=Math.max(-1,Math.min(1,Math.sin(relative)));gain.connect(panner);panner.connect(audioContext.destination);}
 else{gain.connect(audioContext.destination);}
 osc.start(t);osc.stop(t+(kind==="echo"?.64:.18));
}
function playRemoteAcoustic(uid,state){
 const now=Date.now(),previous=remoteSoundTimes.get(uid)||0;
 if(state.hidden===true||state.moving!==true||now-previous<430)return;
 const local=game3d?.getPlayerState();if(!local)return;
 const dx=state.x-local.x,dz=state.z-local.z,distance=Math.hypot(dx,dz);
 const forwardX=-Math.sin(local.yaw),forwardZ=-Math.cos(local.yaw);
 const right=forwardX*dz-forwardZ*dx,dot=forwardX*dx+forwardZ*dz;
 playAcousticTone(distance,Math.atan2(right,dot),"step",game3d?.getSoundOcclusion?.(local,state)??1);
 remoteSoundTimes.set(uid,now);
}
function playRemoteEcho(uid,state){
 const at=Number(state.echoAt)||0;if(!at)return;
 const key="echo:"+uid,previous=remoteSoundTimes.get(key)||0;if(at===previous)return;
 const local=game3d?.getPlayerState();
 if(local){const dx=state.x-local.x,dz=state.z-local.z,dist=Math.hypot(dx,dz),fx=-Math.sin(local.yaw),fz=-Math.cos(local.yaw);playAcousticTone(dist,Math.atan2(fx*dz-fz*dx,fx*dx+fz*dz),"echo",game3d?.getSoundOcclusion?.(local,state)??1);}
 remoteSoundTimes.set(key,at);
}
function updateCreatureControls(){
 const isCreature=Boolean(game3d&&realtimeUid===creatureUid);
 if(creatureEchoButton)creatureEchoButton.hidden=!isCreature;
 if(touchSprintToggle)touchSprintToggle.hidden=false;
 if(flashlightToggle)flashlightToggle.hidden=isCreature;
 if(flashlightKeyHint)flashlightKeyHint.hidden=isCreature;
 if(echoKeyHint)echoKeyHint.hidden=!isCreature;
}
function unlockAudioFromGesture(){
 const AudioCtor=window.AudioContext||window.webkitAudioContext;
 if(!AudioCtor)return;
 if(!audioContext)audioContext=new AudioCtor();
 if(audioContext.state!=="running")audioContext.resume().catch(()=>{});
 if(!footstepNoiseBuffer){
  const n=Math.floor(audioContext.sampleRate*.2);
  footstepNoiseBuffer=audioContext.createBuffer(1,n,audioContext.sampleRate);
  const d=footstepNoiseBuffer.getChannelData(0);
  for(let i=0;i<n;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/n,2);
 }
}
gameScreen.addEventListener("pointerdown",unlockAudioFromGesture,{passive:true});
gameScreen.addEventListener("touchstart",unlockAudioFromGesture,{passive:true});
footstepSoundButton?.addEventListener("pointerdown",unlockAudioFromGesture,{passive:true});
footstepSoundButton?.addEventListener("click",()=>{footstepEnabled=!footstepEnabled;footstepSoundButton.textContent=footstepEnabled?"SON : ACTIVÉ":"SON : COUPÉ";footstepSoundButton.setAttribute("aria-pressed",String(footstepEnabled));if(footstepEnabled)unlockGameAudio();});
footstepVolume?.addEventListener("input",()=>{if(Number(footstepVolume.value)>0)unlockGameAudio();});

const movementKeys = { forward:false, backward:false, turnLeft:false, turnRight:false };
const gamePlayer = { x:64, y:64, angle:0, speed:125 };
const gameWalls = [
 [150,0,18,170],[150,225,18,150],[150,430,18,82],[300,90,18,180],[300,325,18,187],
 [450,0,18,120],[450,175,18,190],[450,445,18,67],[600,85,18,180],[600,325,18,187],
 [0,170,95,16],[205,170,95,16],[355,170,95,16],[505,170,95,16],[655,170,145,16],
 [75,340,93,16],[225,340,93,16],[375,340,93,16],[525,340,93,16],[675,340,45,16]
];

const peerConnections = new Map(), dataChannels = new Map(), remotePlayers = new Map(), pendingIce = new Map();
let realtimeClient=null, realtimeChannel=null, realtimeUid=null, realtimeLobbyId=null, realtimeLobby=null;
let readyRetryTimer=null, stateSendTimer=null;
let gameTickTimer=null;
let gameCode="0000",exitUnlocked=false,gameWinner=null;
const codeSolvedBy=new Set();
const echoReveals=new Map();
let lastHostEchoAt=0;
let phantomNoticeShownFor=null;
function showPhantomVictoryNotice(){
 if(!codeSolvedBy.has(realtimeUid)||phantomNoticeShownFor===realtimeUid)return;
 phantomNoticeShownFor=realtimeUid;
 let notice=document.querySelector("#phantom-victory-notice");
 if(!notice){notice=document.createElement("div");notice.id="phantom-victory-notice";notice.className="phantom-victory-notice";notice.setAttribute("role","status");gameScreen.appendChild(notice);}
 notice.innerHTML="<strong>VOUS AVEZ GAGNÉ</strong><span>Vous êtes désormais un fantôme : vous pouvez continuer à explorer et observer les autres joueurs, mais ils ne peuvent plus vous voir.</span>";
 notice.hidden=false;
}
let nearbySleepTargetUid=null,nearbyWakeTargetUid=null;
const gameConditions=new Map();
function gameDistance(a,b){return a&&b?Math.hypot(Number(a.x)-Number(b.x),Number(a.z)-Number(b.z)):Infinity;}
function currentLocalState(){return game3d?.getPlayerState()||null;}
function allGamePlayers(){const local=currentLocalState();return [{uid:realtimeUid,...(local||{}),role:realtimeUid===creatureUid?"creature":"human",...(gameConditions.get(realtimeUid)||{})},...[...remotePlayers].map(([uid,p])=>({uid,...p,role:uid===creatureUid?"creature":"human",...(gameConditions.get(uid)||{})}))];}

function refreshEchoRevealUI(){
 const now=Date.now();
 for(const [uid,until] of echoReveals)if(!Number.isFinite(until)||until<=now)echoReveals.delete(uid);
 let notice=document.querySelector("#echo-reveal-player");
 if(!notice){notice=document.createElement("div");notice.id="echo-reveal-player";notice.className="echo-reveal-player";notice.setAttribute("role","status");gameScreen.appendChild(notice);}
 let tracker=document.querySelector("#echo-reveal-monster");
 if(!tracker){tracker=document.createElement("div");tracker.id="echo-reveal-monster";tracker.className="echo-reveal-monster";tracker.setAttribute("aria-live","polite");gameScreen.appendChild(tracker);}
 const ownUntil=echoReveals.get(realtimeUid)||0;
 if(realtimeUid!==creatureUid&&ownUntil>now){
  notice.hidden=false;
  notice.innerHTML="<strong>VOUS ÊTES REPÉRÉ !</strong><span>Le monstre vous voit pendant encore <b></b>.</span>";
  notice.querySelector("b").textContent=Math.max(1,Math.ceil((ownUntil-now)/1000))+" s";
 }else{notice.hidden=true;}
 if(realtimeUid===creatureUid){
  const entries=[...echoReveals].filter(([uid,until])=>uid!==creatureUid&&until>now);
  tracker.hidden=entries.length===0;
  tracker.replaceChildren();
  if(entries.length){
   const heading=document.createElement("strong");heading.textContent="JOUEURS REPÉRÉS";tracker.append(heading);
   for(const [uid,until] of entries){
    const row=document.createElement("div");row.className="echo-reveal-row";
    const name=document.createElement("span");name.textContent=realtimeLobby?.playerNames?.[uid]||remotePlayers.get(uid)?.name||"Joueur";
    const timer=document.createElement("b");timer.textContent=Math.max(1,Math.ceil((until-now)/1000))+" s";
    row.append(name,timer);tracker.append(row);
   }
  }
 }else{tracker.hidden=true;}
}

function sendGameAction(action,targetUid,payload={}){if(!realtimeUid||!targetUid)return;const packet={type:"game-action",action,targetUid,...payload};if(realtimeLobby?.hostUid===realtimeUid){handleHostGameAction(realtimeUid,packet);}else{const c=dataChannels.get(realtimeLobby?.hostUid);if(c?.readyState==="open")c.send(JSON.stringify(packet));}}
function openExitCodePanel(){
 if(!game3d||exitUnlocked||realtimeUid===creatureUid)return;
 const local=allGamePlayers().find(p=>p.uid===realtimeUid);
 if(gameDistance(local,game3d.getKeypadPosition())>2.8)return;
 codePanelOpen=true;
 refreshGameHud();
 codeInput?.focus();
}
function closeExitCodePanel(){codePanelOpen=false;refreshGameHud();}
function refreshGameHud(){
 if(!game3d||gameScreen.hidden)return;
 if(gameWinner)showGameEndAnimation();
 const players=allGamePlayers(),local=players.find(p=>p.uid===realtimeUid),isCreature=realtimeUid===creatureUid;
 const target=players.filter(p=>p.uid!==realtimeUid&&p.role!=="creature"&&!p.eliminated).sort((a,b)=>gameDistance(local,a)-gameDistance(local,b))[0];
 const nearTarget=target&&gameDistance(local,target)<=2.0;
 const sleeping=players.filter(p=>p.sleeping&&!p.eliminated).sort((a,b)=>gameDistance(local,a)-gameDistance(local,b))[0];
 const nearSleeping=sleeping&&gameDistance(local,sleeping)<=2.0;
 const canSleep=Boolean(isCreature&&!local?.sleeping&&!local?.eliminated&&nearTarget&&!nearTarget.sleeping&&!gameWinner);
 const canWake=Boolean(!isCreature&&!local?.sleeping&&!local?.eliminated&&nearSleeping&&!gameWinner);
 nearbySleepTargetUid=canSleep?target.uid:null;
 nearbyWakeTargetUid=canWake?sleeping.uid:null;
 if(sleepButton){sleepButton.hidden=!canSleep;sleepButton.innerHTML='ENDORMIR <kbd>E</kbd>';sleepButton.onclick=()=>{if(nearbySleepTargetUid)sendGameAction("sleep",nearbySleepTargetUid);};}
 if(wakeButton){wakeButton.hidden=!canWake;wakeButton.innerHTML='RÉVEILLER <kbd>E</kbd>';wakeButton.onclick=()=>{if(nearbyWakeTargetUid)sendGameAction("wake",nearbyWakeTargetUid);};}
 const keypad=game3d.getKeypadPosition();
 const nearKeypad=gameDistance(local,keypad)<=2.8;
 const canUseKeypad=Boolean(nearKeypad&&!exitUnlocked&&!isCreature&&!local?.eliminated&&!gameWinner);
 if(keypadInteractButton){keypadInteractButton.hidden=!(canUseKeypad&&!codePanelOpen);keypadInteractButton.onclick=openExitCodePanel;}
 if(desktopInteractHint)desktopInteractHint.hidden=!(canSleep||canWake||(canUseKeypad&&!codePanelOpen));
 if(codeEntry)codeEntry.hidden=!(canUseKeypad&&codePanelOpen);
 if(objectiveStatus)objectiveStatus.textContent=gameWinner
  ?(gameWinner===creatureUid?(realtimeUid===creatureUid?"VICTOIRE DU MONSTRE !":"LE MONSTRE A GAGNÉ"):(gameWinner==="humans"?(local?.escaped?"VOUS AVEZ GAGNÉ !":"FIN DE PARTIE — vous n'avez pas franchi la sortie."):"LA PARTIE EST TERMINÉE"))
  :(local?.escaped?"VICTOIRE ! Vous avez entré le code ou franchi la porte.":(exitUnlocked?"La sortie est ouverte : rejoignez la porte !":"Trouvez le panneau qui révèle le code, puis rejoignez la sortie."));
 if(conditionStatus){const c=gameConditions.get(realtimeUid)||{};conditionStatus.textContent=c.eliminated?"ÉLIMINÉ":c.sleeping?"ENDORMI — "+Math.max(0,Math.ceil((c.wakeAt-Date.now())/1000))+" s":"";}
 const disabled=Boolean(local?.sleeping||local?.eliminated||local?.escaped);
 game3d.setPlayerDisabled(disabled);
 if(local?.eliminated&&objectiveStatus)objectiveStatus.textContent="Vous avez été éliminé. Attendez la fin de la partie.";
}

let shownGameEndWinner=null;
function showGameEndAnimation(){
 const overlay=document.querySelector("#game-end-overlay");
 if(!overlay||!gameWinner||shownGameEndWinner===gameWinner)return;
 shownGameEndWinner=gameWinner;
 const local=gameConditions.get(realtimeUid)||{};
 const creatureWon=gameWinner===creatureUid;
 const humanTeamWon=gameWinner==="humans";
 const won=humanTeamWon?(local.escaped||codeSolvedBy.has(realtimeUid)):gameWinner===realtimeUid;
 const title=overlay.querySelector(".game-end-title");
 const detail=overlay.querySelector(".game-end-detail");
 if(title)title.textContent=creatureWon?(won?"VICTOIRE DU MONSTRE":"LE MONSTRE A GAGNÉ"):(won?"VICTOIRE":"FIN DE PARTIE");
 if(detail)detail.textContent=creatureWon
  ?(won?"Tous les survivants ont été neutralisés. Le labyrinthe est à vous.":"Tous les joueurs encore dans le labyrinthe ont été neutralisés. Le monstre a gagné.")
  :humanTeamWon
   ?(won?"Vous avez entré le code ou franchi la porte : vous êtes en sécurité !":"Vous avez été éliminé ou neutralisé avant de sortir. Les autres survivants ont réussi.")
   :"La partie est terminée.";
 overlay.hidden=false;
 overlay.classList.remove("game-end-animate");
 void overlay.offsetWidth;
 overlay.classList.add("game-end-animate");
}
function hideGameEndAnimation(){
 const overlay=document.querySelector("#game-end-overlay");
 if(overlay){overlay.hidden=true;overlay.classList.remove("game-end-animate");}
 shownGameEndWinner=null;
}
function setNetworkStatus(message){const el=document.querySelector("#game-network-status");if(el)el.textContent=game3d && /Joueurs connectés en direct/.test(message) ? "Signalisation active — synchronisation des positions 3D à venir." : message;}
function normAngle(a){while(a>Math.PI)a-=Math.PI*2;while(a< -Math.PI)a+=Math.PI*2;return a;}
async function signalTo(to,type,payload={}){if(realtimeChannel&&to)await realtimeChannel.publish("webrtc-signal",{to,type,payload});}

function attachRtcData(peerUid,channel,hostSide){
 dataChannels.set(peerUid,channel);
 channel.onopen=()=>setNetworkStatus("Joueurs connectés en direct — avatars 3D synchronisés");
 channel.onclose=()=>{dataChannels.delete(peerUid);if(hostSide){remotePlayers.delete(peerUid);game3d?.updateRemotePlayers([...remotePlayers].map(([uid,p])=>({uid,...p})));}};
 channel.onmessage=event=>{
  let packet;try{packet=JSON.parse(event.data);}catch{return;}
  if(hostSide&&packet.type==="game-action"){handleHostGameAction(peerUid,packet);return;}
  if(hostSide&&packet.type==="player-state"){
   const s=packet.state||{};
   if(game3d){
    const x=Number(s.x),y=Number(s.y),z=Number(s.z),yaw=Number(s.yaw),pitch=Number(s.pitch);
    const b=game3d.world.bounds;
    if(![x,y,z,yaw,pitch].every(Number.isFinite)||x<b.minX+0.4||x>b.maxX-0.4||z<b.minZ+0.4||z>b.maxZ-0.4||y<0.5||y>2.5)return;
    const previous=remotePlayers.get(peerUid);
    const incoming={x,y,z,yaw,pitch,role:peerUid===creatureUid?"creature":"human",name:realtimeLobby?.playerNames?.[peerUid]||"Joueur",moving:s.moving===true,sprinting:s.sprinting===true,hidden:s.hidden===true,echoAt:Number(s.echoAt)||0,revealedUntil:echoReveals.get(peerUid)||0,...(gameConditions.get(peerUid)||{})};
    playRemoteAcoustic(peerUid,incoming);playRemoteEcho(peerUid,incoming);
    remotePlayers.set(peerUid,{...incoming,lastSeen:Date.now(),heardFootstepAt:previous?.heardFootstepAt||0});
    game3d.updateRemotePlayers([...remotePlayers].filter(([uid])=>!codeSolvedBy.has(uid)).map(([uid,p])=>({uid,...p,name:realtimeLobby?.playerNames?.[uid]||p.name||"Joueur"})));
   }else{
    const x=Number(s.x),y=Number(s.y),angle=Number(s.angle);
    if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(angle)||x<12||x>788||y<12||y>500||collidesAt(x,y))return;
    remotePlayers.set(peerUid,{x,y,angle,lastSeen:Date.now()});
   }
   sendSnapshot();
  }else if(!hostSide&&packet.type==="player-snapshot"){
   if(typeof packet.gameCode==="string")gameCode=packet.gameCode;
   if(typeof packet.exitUnlocked==="boolean"){exitUnlocked=packet.exitUnlocked;game3d?.setExitUnlocked(exitUnlocked);}
   if(typeof packet.gameWinner==="string")gameWinner=packet.gameWinner;
   if(packet.echoReveals&&typeof packet.echoReveals==="object"){echoReveals.clear();for(const [uid,until] of Object.entries(packet.echoReveals)){const expiry=Number(until);if(Number.isFinite(expiry)&&expiry>Date.now())echoReveals.set(uid,expiry);}refreshEchoRevealUI();}
    if(Array.isArray(packet.codeSolvedBy)){codeSolvedBy.clear();for(const uid of packet.codeSolvedBy)if(typeof uid==="string")codeSolvedBy.add(uid);showPhantomVictoryNotice();}
   if(typeof packet.creatureUid==="string"){
    creatureUid=packet.creatureUid;
    game3d?.setCreatureMode(realtimeUid===creatureUid);
    updateCreatureControls();
   }
   const seen=new Set();
   for(const p of packet.players||[]){
    if(!p)continue;
    if(p.uid===realtimeUid){
     gameConditions.set(realtimeUid,{sleeping:p.sleeping===true,wakeAt:Number(p.wakeAt)||0,eliminated:p.eliminated===true,escaped:p.escaped===true});
     continue;
    }
    if(game3d){
     const x=Number(p.x),y=Number(p.y),z=Number(p.z),yaw=Number(p.yaw),pitch=Number(p.pitch);
     if(![x,y,z,yaw,pitch].every(Number.isFinite))continue;
     const incoming={x,y,z,yaw,pitch,role:p.role==="creature"?"creature":"human",name:typeof p.name==="string"?p.name:(realtimeLobby?.playerNames?.[p.uid]||"Joueur"),moving:p.moving===true,sprinting:p.sprinting===true,hidden:p.hidden===true,echoAt:Number(p.echoAt)||0,revealedUntil:Number(p.revealedUntil)||0,sleeping:p.sleeping===true,eliminated:p.eliminated===true,escaped:p.escaped===true,wakeAt:Number(p.wakeAt)||0};
     playRemoteAcoustic(p.uid,incoming);playRemoteEcho(p.uid,incoming);
     seen.add(p.uid);remotePlayers.set(p.uid,{...incoming,lastSeen:Date.now()});
    }else{
     const x=Number(p.x),y=Number(p.y),angle=Number(p.angle);
     if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(angle))continue;
     seen.add(p.uid);remotePlayers.set(p.uid,{x,y,angle,lastSeen:Date.now()});
    }
   }
   for(const uid of [...remotePlayers.keys()])if(!seen.has(uid))remotePlayers.delete(uid);
   game3d?.updateRemotePlayers([...remotePlayers].filter(([uid])=>!codeSolvedBy.has(uid)).map(([uid,p])=>({uid,...p,name:realtimeLobby?.playerNames?.[uid]||p.name||"Joueur",...(gameConditions.get(uid)||{})})));refreshGameHud();
  }
 };
}

function newPeer(peerUid,hostSide){
 const pc=new RTCPeerConnection({iceServers:[{urls:"stun:stun.l.google.com:19302"}]});
 peerConnections.set(peerUid,pc);if(!pendingIce.has(peerUid))pendingIce.set(peerUid,[]);
 pc.onicecandidate=e=>{if(e.candidate)signalTo(peerUid,"ice",e.candidate.toJSON()).catch(console.warn);};
 pc.onconnectionstatechange=()=>{if(pc.connectionState==="connected")setNetworkStatus("Joueurs connectés en direct");else if(pc.connectionState==="failed")setNetworkStatus("Connexion directe impossible — réseau restrictif");};
 if(hostSide)attachRtcData(peerUid,pc.createDataChannel("game-state"),true);
 else pc.ondatachannel=e=>attachRtcData(peerUid,e.channel,false);
 return pc;
}

function sendSnapshot(){
 const now=Date.now();
 for(const [uid,p] of remotePlayers){if(now-p.lastSeen>6000){remotePlayers.delete(uid);peerConnections.get(uid)?.close();peerConnections.delete(uid);dataChannels.delete(uid);}}
 const local=game3d?.getPlayerState()||{x:gamePlayer.x,y:gamePlayer.y,angle:gamePlayer.angle,...(gameConditions.get(realtimeUid)||{})};
 const names=realtimeLobby?.playerNames||{};
 const players=[{uid:realtimeUid,...local,name:names[realtimeUid]||"Joueur",role:realtimeUid===creatureUid?"creature":"human"},...[...remotePlayers].map(([uid,p])=>({uid,...p,name:names[uid]||p.name||"Joueur",role:uid===creatureUid?"creature":"human"}))];
 const visiblePlayers=players.filter(p=>!codeSolvedBy.has(p.uid)).map(p=>({...p,...(gameConditions.get(p.uid)||{}),revealedUntil:echoReveals.get(p.uid)||0}));
 refreshEchoRevealUI();
 const packet=JSON.stringify({type:"player-snapshot",creatureUid,players:visiblePlayers,exitUnlocked,gameWinner,gameCode,codeSolvedBy:[...codeSolvedBy],echoReveals:Object.fromEntries(echoReveals)});
 for(const c of dataChannels.values())if(c.readyState==="open")c.send(packet);
}
async function addQueuedIce(uid,pc){const q=pendingIce.get(uid)||[];pendingIce.set(uid,[]);for(const c of q){try{await pc.addIceCandidate(new RTCIceCandidate(c));}catch(e){console.warn("ICE ignoré",e);}}}

async function onSignal(message){
 const from=message.clientId,s=message.data||{};if(!from||from===realtimeUid||s.to!==realtimeUid||!(realtimeLobby?.playerUids||[]).includes(from))return;
 const host=realtimeLobby.hostUid===realtimeUid;
 if(host){
  if(s.type==="leave"){peerConnections.get(from)?.close();peerConnections.delete(from);dataChannels.delete(from);remotePlayers.delete(from);sendSnapshot();return;}
  if(s.type==="ready"){
   let pc=peerConnections.get(from);if(!pc)pc=newPeer(from,true);
   if(pc.signalingState==="stable"&&!pc.remoteDescription){const offer=await pc.createOffer();await pc.setLocalDescription(offer);}
   if(pc.localDescription)await signalTo(from,"offer",pc.localDescription.toJSON());
   return;
  }
  const pc=peerConnections.get(from);if(!pc)return;
  if(s.type==="answer"&&pc.signalingState==="have-local-offer"){await pc.setRemoteDescription(new RTCSessionDescription(s.payload));await addQueuedIce(from,pc);}
  else if(s.type==="ice"){if(pc.remoteDescription){try{await pc.addIceCandidate(new RTCIceCandidate(s.payload));}catch(e){console.warn("ICE ignoré",e);}}else pendingIce.get(from).push(s.payload);}
  return;
 }
 if(from!==realtimeLobby.hostUid)return;
 if(s.type==="offer"){
  if(readyRetryTimer!==null){clearInterval(readyRetryTimer);readyRetryTimer=null;}
  let pc=peerConnections.get(from);if(pc?.remoteDescription)return;if(!pc)pc=newPeer(from,false);
  await pc.setRemoteDescription(new RTCSessionDescription(s.payload));await addQueuedIce(from,pc);
  const answer=await pc.createAnswer();await pc.setLocalDescription(answer);await signalTo(from,"answer",pc.localDescription.toJSON());return;
 }
 const pc=peerConnections.get(from);if(!pc){if(s.type==="ice"){const q=pendingIce.get(from)||[];q.push(s.payload);pendingIce.set(from,q);}return;}
 if(s.type==="ice"){if(pc.remoteDescription){try{await pc.addIceCandidate(new RTCIceCandidate(s.payload));}catch(e){console.warn("ICE ignoré",e);}}else pendingIce.get(from).push(s.payload);}
 else if(s.type==="leave"){pc.close();peerConnections.delete(from);dataChannels.delete(from);}
}

async function startMultiplayer(lobby){
 if(realtimeLobbyId===lobby.id&&realtimeClient)return;
 await stopMultiplayer();
 if(!window.AblyPubSub?.createClient){setNetworkStatus("Bibliothèque Ably Pub/Sub v3 indisponible");return;}
 const user=await playerReady;realtimeUid=user.uid;realtimeLobbyId=lobby.id;realtimeLobby=lobby;
 const spawnAssignments=game3d?.getSpawnAssignments?.(lobby.playerUids||[],creatureUid);
 if(spawnAssignments?.[realtimeUid])game3d.setPlayerSpawn(spawnAssignments[realtimeUid]);
 game3d?.setCreatureMode(realtimeUid===creatureUid);
 updateCreatureControls();
 setNetworkStatus("Connexion au service de signalisation…");
 realtimeClient=window.AblyPubSub.createClient({authCallback:async(_params,callback)=>{
  try{
   const u=await playerReady,idToken=await u.getIdToken(true);
   const response=await fetch("/api/ably-token",{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+idToken},body:JSON.stringify({lobbyId:lobby.id}),cache:"no-store"});
   if(!response.ok)throw new Error("Authentification Ably refusée ("+response.status+"): "+await response.text());
   callback(null,await response.text());
  }catch(error){callback(error,null);}
 }});
 realtimeClient.connection.on(change=>{if(change.current==="connected")setNetworkStatus("Signalisation connectée — établissement des connexions directes…");if(change.current==="failed"){setNetworkStatus("Échec de connexion Ably");console.error(change.reason);}});
 realtimeChannel=realtimeClient.channels.get("game:"+lobby.id);
 await realtimeChannel.subscribe("webrtc-signal",m=>onSignal(m).catch(e=>console.error("Signal WebRTC",e)));
 if(lobby.hostUid===realtimeUid)setNetworkStatus("En attente des autres joueurs…");
 else{setNetworkStatus("Connexion à l’hôte…");const ready=()=>signalTo(lobby.hostUid,"ready").catch(console.warn);ready();readyRetryTimer=setInterval(ready,1200);}
 stateSendTimer=setInterval(()=>{
  if(gameScreen.hidden||gameEscaped)return;
  if(lobby.hostUid===realtimeUid){processGameTimers();sendSnapshot();}
  else{
   const c=dataChannels.get(lobby.hostUid);
   if(c?.readyState==="open"){
    const state={...(game3d?.getPlayerState()||{x:gamePlayer.x,y:gamePlayer.y,angle:gamePlayer.angle}),...(gameConditions.get(realtimeUid)||{})};
    c.send(JSON.stringify({type:"player-state",state}));
   }
  }
 },100);
}

async function stopMultiplayer(){
 if(readyRetryTimer!==null)clearInterval(readyRetryTimer);if(stateSendTimer!==null)clearInterval(stateSendTimer);readyRetryTimer=null;stateSendTimer=null;
 if(realtimeChannel&&realtimeUid){const targets=realtimeLobby?.hostUid===realtimeUid?[...peerConnections.keys()]:(realtimeLobby?.hostUid?[realtimeLobby.hostUid]:[]);await Promise.allSettled(targets.map(uid=>signalTo(uid,"leave")));}
 for(const pc of peerConnections.values())pc.close();peerConnections.clear();dataChannels.clear();pendingIce.clear();remotePlayers.clear();
 try{realtimeClient?.close();}catch{}realtimeClient=null;realtimeChannel=null;realtimeUid=null;realtimeLobbyId=null;realtimeLobby=null;setNetworkStatus("Connexion multijoueur arrêtée");
}

function collidesAt(x,y){
 if(x<12||y<12||x>788||y>500)return true;
 return gameWalls.some(([wx,wy,ww,wh])=>x>=wx-8&&x<=wx+ww+8&&y>=wy-8&&y<=wy+wh+8);
}
function castWall(angle){
 const step=3,dx=Math.cos(angle),dy=Math.sin(angle);
 for(let d=0;d<850;d+=step){
  const x=gamePlayer.x+dx*d,y=gamePlayer.y+dy*d;
  if(x>735&&y>438&&y<505)return {distance:d,door:true};
  if(collidesAt(x,y))return {distance:d,door:false};
 }
 return {distance:850,door:false};
}
function drawGameScene(){
 const ctx=gameCanvas.getContext("2d"),w=gameCanvas.width,h=gameCanvas.height,horizon=h*.48;
 const ceiling=ctx.createLinearGradient(0,0,0,horizon);ceiling.addColorStop(0,"#020303");ceiling.addColorStop(1,"#171a17");ctx.fillStyle=ceiling;ctx.fillRect(0,0,w,horizon);
 const floor=ctx.createLinearGradient(0,horizon,0,h);floor.addColorStop(0,"#292b27");floor.addColorStop(1,"#050606");ctx.fillStyle=floor;ctx.fillRect(0,horizon,w,h-horizon);
 const fov=Math.PI/2.9;
 for(let x=0;x<w;x+=2){
  const rayAngle=gamePlayer.angle+(x/w-.5)*fov,hit=castWall(rayAngle),distance=Math.max(1,hit.distance*Math.cos(rayAngle-gamePlayer.angle));
  const wallHeight=Math.min(h*1.6,h*145/distance),top=horizon-wallHeight/2,shade=Math.max(18,Math.min(145,150-distance*.22));
  ctx.fillStyle=hit.door?"#89917e":"rgb("+Math.round(shade*.72)+","+Math.round(shade*.76)+","+Math.round(shade*.7)+")";ctx.fillRect(x,top,2,wallHeight);
 }

 for(const [uid,p] of remotePlayers){
  const dx=p.x-gamePlayer.x,dy=p.y-gamePlayer.y,dist=Math.hypot(dx,dy),rel=normAngle(Math.atan2(dy,dx)-gamePlayer.angle);
  if(Math.abs(rel)>fov/2||dist<8)continue;
  if(castWall(gamePlayer.angle+rel).distance+8<dist)continue;
  const sx=(.5+rel/fov)*w,bh=Math.max(18,Math.min(150,12500/dist)),bw=bh*.34,fy=horizon+bh*.52;
  ctx.save();ctx.globalAlpha=Math.max(.35,Math.min(.9,1-dist/900));ctx.fillStyle="#a9c2ad";ctx.beginPath();ctx.arc(sx,fy-bh*.82,bw*.28,0,Math.PI*2);ctx.fill();ctx.fillRect(sx-bw*.32,fy-bh*.65,bw*.64,bh*.62);ctx.font="10px monospace";ctx.textAlign="center";ctx.fillText("JOUEUR",sx,fy-bh*.98);ctx.restore();
 }

 const light=ctx.createRadialGradient(w/2,h*.54,5,w/2,h*.54,w*.55);light.addColorStop(0,"rgba(210,220,205,.12)");light.addColorStop(1,"rgba(0,0,0,.62)");ctx.fillStyle=light;ctx.fillRect(0,0,w,h);
 const vignette=ctx.createRadialGradient(w/2,h/2,h*.2,w/2,h/2,h*.8);vignette.addColorStop(0,"transparent");vignette.addColorStop(1,"rgba(0,0,0,.8)");ctx.fillStyle=vignette;ctx.fillRect(0,0,w,h);
 if(gameEscaped){ctx.fillStyle="#000c";ctx.fillRect(0,0,w,h);ctx.textAlign="center";ctx.fillStyle="#fff";ctx.font="bold 30px monospace";ctx.fillText("VOUS ÊTES SORTI",w/2,h/2);ctx.font="14px monospace";ctx.fillText("Vous avez trouvé la sortie.",w/2,h/2+28);ctx.textAlign="left";}
}
function gameLoop(timestamp){
 if(gameScreen.hidden){gameFrame=null;return;}
 const delta=Math.min((timestamp-(gameLastFrame||timestamp))/1000,.04);gameLastFrame=timestamp;
 gamePlayer.angle+=(Number(movementKeys.turnRight)-Number(movementKeys.turnLeft))*1.8*delta;
 const direction=Number(movementKeys.forward)-Number(movementKeys.backward);
 updateFootsteps(timestamp,direction!==0);
 const dx=Math.cos(gamePlayer.angle)*direction*gamePlayer.speed*delta,dy=Math.sin(gamePlayer.angle)*direction*gamePlayer.speed*delta;
 if(!gameEscaped){
  if(!collidesAt(gamePlayer.x+dx,gamePlayer.y))gamePlayer.x+=dx;
  if(!collidesAt(gamePlayer.x,gamePlayer.y+dy))gamePlayer.y+=dy;
  if(gamePlayer.x>730&&gamePlayer.y>438){gameEscaped=true;for(const key of Object.keys(movementKeys))movementKeys[key]=false;const hint=document.querySelector("#game-hint");if(hint)hint.textContent="Vous avez trouvé la sortie !";}
 }
 drawGameScene();gameFrame=window.requestAnimationFrame(gameLoop);
}
function playCreatureRoulette(lobby) {
  const overlay = document.querySelector("#creature-roulette");
  const nameNode = document.querySelector("#roulette-player-name");
  const statusNode = document.querySelector("#roulette-status");
  const players = Array.isArray(lobby.playerUids) ? lobby.playerUids : [];
  if (!overlay || !nameNode || !players.length || !lobby.creatureUid) return Promise.resolve();

  // Les noms sont enregistrés dans playerNames par UID dans Firestore.
  // On utilise cette source pour chaque joueur, pas un libellé générique.
  const playerNames = lobby.playerNames && typeof lobby.playerNames === "object"
    ? lobby.playerNames
    : {};
  const labels = players.map((uid, index) => {
    const savedName = typeof playerNames[uid] === "string" ? playerNames[uid].trim() : "";
    if (savedName) return savedName.slice(0, 20);
    if (uid === lobby.hostUid && typeof lobby.hostName === "string" && lobby.hostName.trim()) {
      return lobby.hostName.trim().slice(0, 20);
    }
    return "Joueur " + (index + 1);
  });
  const winnerIndex = players.indexOf(lobby.creatureUid);
  if (winnerIndex < 0) return Promise.resolve();

  overlay.hidden = false;
  overlay.classList.remove("is-revealed");
  statusNode.textContent = "DÉSIGNATION DE LA CRÉATURE";
  nameNode.textContent = "…";
  const duration = 5200;
  const startedAt = performance.now();
  let tick = 0;

  return new Promise(resolve => {
    const spin = () => {
      const elapsed = performance.now() - startedAt;
      const progress = Math.min(1, elapsed / duration);
      const index = progress >= 1
        ? winnerIndex
        : (tick++ + Math.floor(elapsed / 110)) % labels.length;
      nameNode.textContent = labels[index];
      if (progress < 1) {
        const delay = 55 + Math.pow(progress, 3) * 420;
        window.setTimeout(spin, delay);
        return;
      }
      overlay.classList.add("is-revealed");
      statusNode.textContent = "LA CRÉATURE A ÉTÉ CHOISIE";
      window.setTimeout(() => {
        overlay.hidden = true;
        resolve();
      }, 1900);
    };
    spin();
  });
}

async function showGameScreen(lobby){
 document.body.classList.add("is-playing");
 requestGameFullscreen().catch(()=>{});
 if(activeGameLobbyId===lobby.id && game3d)return;
 activeGameLobbyId=lobby.id;heroSection.hidden=true;activeRoom.hidden=true;publicPanel.hidden=true;gameScreen.hidden=false;
 gamePlayerCount.textContent="Joueurs dans le salon : "+(lobby.playerCount||lobby.playerUids?.length||1)+"/8";
 unlockGameAudio();
 const hint=document.querySelector("#game-hint");
 if(hint)hint.textContent="ZQSD/WASD : avancer · Souris : regarder · F : lampe · M : son · A : écho (créature).";
 gameCanvas.hidden=true;game3dContainer.hidden=false;
 try {
  creatureUid=typeof lobby.creatureUid==="string"?lobby.creatureUid:creatureUid;
  gameCode=makeGameCode(lobby);exitUnlocked=false;gameWinner=null;gameConditions.clear();codeSolvedBy.clear();echoReveals.clear();lastHostEchoAt=0;phantomNoticeShownFor=null;touchSprintEnabled=false;game3d?.setSprintEnabled(false);if(touchSprintToggle){touchSprintToggle.setAttribute("aria-pressed","false");touchSprintToggle.innerHTML='SPRINT <span>OFF</span>';}document.querySelector("#phantom-victory-notice")?.remove();hideGameEndAnimation();
  const matchSeed=lobby.updatedAt?.toMillis?.()??lobby.updatedAt?.seconds??lobby.gameCode??gameCode;
  game3d=createLabyrinthGame3D(game3dContainer,{code:gameCode,seed:matchSeed});
  game3d.setSprintEnabled(touchSprintEnabled);
  game3d.setFlashlightEnabled(flashlightEnabled);
  game3d.setCreatureMode(realtimeUid===creatureUid);
  game3d.setExitUnlocked(false);
  codePanelOpen=false;
  game3d.setInteractListener(openExitCodePanel);
  game3d.setMovementListener((moving,timestamp)=>updateFootsteps(timestamp,moving));
  updateCreatureControls();
  setNetworkStatus("Labyrinthe 3D actif — commandes tactiles disponibles sur mobile.");
  if(gameTickTimer!==null)clearInterval(gameTickTimer);gameTickTimer=setInterval(refreshGameHud,180);refreshGameHud();
 } catch(error) {
  console.error("Initialisation 3D impossible :",error);
  game3dContainer.hidden=true;gameCanvas.hidden=false;
  setNetworkStatus("Mode 3D indisponible — retour à la vue de secours.");
  gameEscaped=false;gameLastFrame=0;gameFrame=window.requestAnimationFrame(gameLoop);
 }
 startMultiplayer(lobby).catch(error=>{console.error("Multijoueur :",error);setNetworkStatus("Connexion multijoueur impossible");});
}
function stopGameScreen(){
 document.body.classList.remove("is-playing");
 const exitFullscreen=document.exitFullscreen||document.webkitExitFullscreen;
 if((document.fullscreenElement||document.webkitFullscreenElement)&&exitFullscreen)Promise.resolve(exitFullscreen.call(document)).catch(()=>{});
 stopMultiplayer().catch(error=>console.warn('Arrêt multijoueur :',error));
 if(echoCooldownTimer!==null){clearTimeout(echoCooldownTimer);echoCooldownTimer=null;}
 if(gameTickTimer!==null){clearInterval(gameTickTimer);gameTickTimer=null;}gameConditions.clear();codeSolvedBy.clear();echoReveals.clear();lastHostEchoAt=0;touchSprintEnabled=false;game3d?.setSprintEnabled(false);if(touchSprintToggle){touchSprintToggle.setAttribute("aria-pressed","false");touchSprintToggle.innerHTML='SPRINT <span>OFF</span>';}phantomNoticeShownFor=null;document.querySelector("#phantom-victory-notice")?.remove();exitUnlocked=false;gameWinner=null;
 if(creatureEchoButton){creatureEchoButton.hidden=true;creatureEchoButton.disabled=false;creatureEchoButton.textContent="ÉCHO SONORE";}
 remoteSoundTimes.clear();lastCreatureStep=0;
 if(game3d){game3d.destroy();game3d=null;}
 document.querySelector("#echo-reveal-player")?.remove();document.querySelector("#echo-reveal-monster")?.remove();
 if(game3dContainer){game3dContainer.hidden=true;game3dContainer.replaceChildren();}
 gameCanvas.hidden=false;
 hideGameEndAnimation();gameScreen.hidden=true;if(gameFrame!==null)window.cancelAnimationFrame(gameFrame);gameFrame=null;gameLastFrame=0;activeGameLobbyId=null;gameEscaped=false;
 for(const key of Object.keys(movementKeys))movementKeys[key]=false;lastStepTime=0;heroSection.hidden=false;document.exitPointerLock?.();
}

async function requestGameFullscreen(){
 if(document.fullscreenElement||document.webkitFullscreenElement)return true;
 const request=gameScreen.requestFullscreen||gameScreen.webkitRequestFullscreen;
 if(!request)return false;
 await request.call(gameScreen);return true;
}
function updateFullscreenButton(){
 const active=Boolean(document.fullscreenElement||document.webkitFullscreenElement);
 if(!fullscreenToggle)return;
 fullscreenToggle.innerHTML=active?"⛶ QUITTER PLEIN ÉCRAN":"⛶ PLEIN ÉCRAN";
 fullscreenToggle.setAttribute("aria-label",active?"Quitter le plein écran":"Activer le plein écran");
 fullscreenToggle.title=active?"Quitter le plein écran":"Activer le plein écran";
}
fullscreenToggle?.addEventListener("click",async()=>{
 try{if(document.fullscreenElement||document.webkitFullscreenElement){const exit=document.exitFullscreen||document.webkitExitFullscreen;if(exit)await exit.call(document);}else await requestGameFullscreen();}
 catch(error){console.warn("Plein écran non disponible :",error);}
 updateFullscreenButton();
});
document.addEventListener("fullscreenchange",updateFullscreenButton);
document.addEventListener("webkitfullscreenchange",updateFullscreenButton);

function makeGameCode(lobby){
 if(typeof lobby.gameCode==="string"&&/^\d{4}$/.test(lobby.gameCode))return lobby.gameCode;
 const startedAt=lobby.startedAt?.toMillis?.()??lobby.updatedAt?.toMillis?.()??(Number(lobby.updatedAt?.seconds)||0)*1000;
 let h=2166136261;for(const ch of String(lobby.id||"partie")+":"+String(startedAt||"debut")){h^=ch.charCodeAt(0);h=Math.imul(h,16777619);}
 return String((h>>>0)%10000).padStart(4,"0");
}
function hostPlayer(uid){return allGamePlayers().find(p=>p.uid===uid)||null;}
function handleHostGameAction(from,packet){
 if(realtimeLobby?.hostUid!==realtimeUid||gameWinner)return;
 const actor=hostPlayer(from);
 if(!actor)return;
 if(packet.action==="echo"){
  const now=Date.now();
  if(from!==creatureUid||now-lastHostEchoAt<8000)return;
  lastHostEchoAt=now;
  const forwardX=-Math.sin(Number(actor.yaw)||0),forwardZ=-Math.cos(Number(actor.yaw)||0);
  const halfAngle=Math.cos(44*Math.PI/180);
  for(const candidate of allGamePlayers()){
   if(candidate.uid===creatureUid||candidate.hidden||candidate.sleeping||candidate.eliminated||candidate.escaped||codeSolvedBy.has(candidate.uid))continue;
   const dx=Number(candidate.x)-Number(actor.x),dz=Number(candidate.z)-Number(actor.z);
   const distance=Math.hypot(dx,dz);
   if(!Number.isFinite(distance)||distance<0.1||distance>36)continue;
   const facing=(forwardX*dx+forwardZ*dz)/distance;
   if(facing<halfAngle)continue;
   const visibility=game3d?.getSoundOcclusion?.(actor,candidate)??1;
   if(visibility<0.72)continue;
   echoReveals.set(candidate.uid,now+30000);
  }
  game3d?.updateRemotePlayers([...remotePlayers].map(([uid,p])=>({uid,...p,name:realtimeLobby?.playerNames?.[uid]||p.name||"Joueur",revealedUntil:echoReveals.get(uid)||0,...(gameConditions.get(uid)||{})})));
  refreshEchoRevealUI();
  sendSnapshot();
  refreshGameHud();
  return;
 }
 const target=hostPlayer(packet.targetUid);
 if(!target||target.eliminated||target.escaped||target.uid===creatureUid)return;
 if(packet.action==="sleep"&&from===creatureUid&&target.role==="human"&&!target.sleeping&&gameDistance(actor,target)<=2.0){gameConditions.set(target.uid,{sleeping:true,wakeAt:Date.now()+60000,eliminated:false,escaped:false});}
 if(packet.action==="wake"&&from!==creatureUid&&target.sleeping&&gameDistance(actor,target)<=2.0){gameConditions.set(target.uid,{sleeping:false,wakeAt:0,eliminated:false,escaped:false});}
 // Le joueur qui valide le code est garanti gagnant, mais reste libre de se déplacer et d’interagir.
 if(packet.action==="code"&&from!==creatureUid&&gameDistance(actor,game3d.getExitPosition())<=2.7){
  if(String(packet.code||"")===gameCode){
   exitUnlocked=true;game3d.setExitUnlocked(true);
   codeSolvedBy.add(from);showPhantomVictoryNotice();
  }else if(objectiveStatus)objectiveStatus.textContent="Code incorrect. Réessayez.";
 }
 sendSnapshot();checkCreatureVictory();refreshGameHud();
}
function checkCreatureVictory(){
 if(realtimeLobby?.hostUid!==realtimeUid||gameWinner||!creatureUid)return false;
 const roster=Array.isArray(realtimeLobby.playerUids)?realtimeLobby.playerUids:[];
 const humans=roster.filter(uid=>uid&&uid!==creatureUid);
 if(!humans.length)return false;
 // La manche se termine quand chaque humain est sorti ou neutralisé.
 // Un joueur déjà sorti reste gagnant même si les autres meurent ensuite.
 const allResolved=humans.every(uid=>{
  const state=gameConditions.get(uid)||remotePlayers.get(uid)||{};
  return codeSolvedBy.has(uid)||state.escaped===true||state.eliminated===true||state.sleeping===true;
 });
 if(!allResolved)return false;
 const atLeastOneEscaped=humans.some(uid=>{
  const state=gameConditions.get(uid)||remotePlayers.get(uid)||{};
  return codeSolvedBy.has(uid)||state.escaped===true;
 });
 gameWinner=atLeastOneEscaped?"humans":creatureUid;
 sendSnapshot();refreshGameHud();return true;
}
function processGameTimers(){
 if(realtimeLobby?.hostUid!==realtimeUid||gameWinner)return;
 const now=Date.now();
 for(const [uid,state] of gameConditions){if(state.sleeping&&state.wakeAt<=now){gameConditions.set(uid,{sleeping:false,wakeAt:0,eliminated:true,escaped:false});}}
 // Les joueurs encore vivants gagnent individuellement en franchissant la porte.
 if(exitUnlocked){
  for(const p of allGamePlayers()){
   if(p.uid!==creatureUid&&!p.escaped&&!p.eliminated&&!p.sleeping&&gameDistance(p,game3d.getExitPosition())<=2.0){
    gameConditions.set(p.uid,{sleeping:false,wakeAt:0,eliminated:false,escaped:true});
   }
  }
 }
 checkCreatureVictory();
 game3d?.updateRemotePlayers([...remotePlayers].map(([uid,p])=>({uid,...p,name:realtimeLobby?.playerNames?.[uid]||p.name||"Joueur",revealedUntil:echoReveals.get(uid)||0,...(gameConditions.get(uid)||{})})));
}
codeSubmit?.addEventListener("click",()=>{
 const value=String(codeInput?.value||"").replace(/\D/g,"").slice(0,4);
 if(value.length!==4){if(objectiveStatus)objectiveStatus.textContent="Le code doit contenir exactement 4 chiffres.";return;}
 sendGameAction("code",realtimeUid,{code:value});
});
codeInput?.addEventListener("input",()=>{codeInput.value=String(codeInput.value||"").replace(/\D/g,"").slice(0,4);});
codeInput?.addEventListener("keydown",event=>{if(event.key==="Enter"){event.preventDefault();codeSubmit?.click();}});
codeClose?.addEventListener("click",closeExitCodePanel);
keypadInteractButton?.addEventListener("click",openExitCodePanel);
window.addEventListener("keydown",event=>{
 if(event.code==="KeyE"&&!event.repeat&&!gameScreen.hidden&&!event.target?.matches?.("input,textarea,select,[contenteditable='true']")){
  event.preventDefault();
  if(codePanelOpen){closeExitCodePanel();return;}
  if(nearbySleepTargetUid){sendGameAction("sleep",nearbySleepTargetUid);return;}
  if(nearbyWakeTargetUid){sendGameAction("wake",nearbyWakeTargetUid);return;}
  openExitCodePanel();
 }
 if(event.code==="Escape"&&codePanelOpen){event.preventDefault();closeExitCodePanel();}
});
creatureEchoButton?.addEventListener("click",()=>{
 if(!game3d||realtimeUid!==creatureUid||!game3d.emitEcho())return;
 playAcousticTone(0,0,"echo");
 sendGameAction("echo",realtimeUid);
 creatureEchoButton.disabled=true;creatureEchoButton.textContent="ÉCHO EN RECHARGE";
 const hint=document.querySelector("#game-hint");
 if(hint)hint.textContent="Votre écho révèle les sons proches pendant quelques secondes.";
 if(echoCooldownTimer!==null)clearTimeout(echoCooldownTimer);
 echoCooldownTimer=setTimeout(()=>{if(creatureEchoButton){creatureEchoButton.disabled=false;creatureEchoButton.textContent="ÉCHO SONORE";}echoCooldownTimer=null;},8000);
});

touchSprintToggle?.addEventListener("click",()=>{
 touchSprintEnabled=!touchSprintEnabled;
 game3d?.setSprintEnabled(touchSprintEnabled);
 touchSprintToggle.setAttribute("aria-pressed",String(touchSprintEnabled));
 touchSprintToggle.innerHTML=touchSprintEnabled?'SPRINT <span>ON</span>':'SPRINT <span>OFF</span>';
});
flashlightToggle?.addEventListener("click",()=>{flashlightEnabled=!flashlightEnabled;game3d?.setFlashlightEnabled(flashlightEnabled);flashlightToggle.innerHTML=flashlightEnabled?"LAMPE <kbd>F</kbd>":"LAMPE ÉTEINTE <kbd>F</kbd>";flashlightToggle.setAttribute("aria-pressed",String(flashlightEnabled));});

function setMovementKey(key,pressed){
 if(typeof key!=="string"||!key)return;
 const k=key.toLowerCase();
 if(["z","w","arrowup"].includes(k))movementKeys.forward=pressed;
 if(k==="s"||k==="arrowdown")movementKeys.backward=pressed;
 if(["q","a","arrowleft"].includes(k))movementKeys.turnLeft=pressed;
 if(["d","arrowright"].includes(k))movementKeys.turnRight=pressed;
}
window.addEventListener("keydown",event=>{
 if(gameScreen.hidden)return;
 if(["ArrowUp","ArrowDown","ArrowLeft","ArrowRight"," "].includes(event.key))event.preventDefault();
 if(event.repeat)return;
 const key=event.key.toLowerCase();
 if(key==="f"){flashlightToggle?.click();return;}
 if(key==="m"){footstepSoundButton?.click();return;}
 if(event.code==="KeyA"&&realtimeUid===creatureUid){event.preventDefault();creatureEchoButton?.click();return;}
 setMovementKey(event.key,true);
});
window.addEventListener("keyup",event=>{if(typeof event.key==="string")setMovementKey(event.key,false);});
window.addEventListener("blur",()=>{for(const key of Object.keys(movementKeys))movementKeys[key]=false;});
document.querySelectorAll(".touch-controls [data-dir]").forEach(button=>{
 const dir=button.dataset.dir;
 const press=event=>{event.preventDefault();if(dir==="up")movementKeys.forward=true;if(dir==="down")movementKeys.backward=true;};
 const release=()=>{if(dir==="up")movementKeys.forward=false;if(dir==="down")movementKeys.backward=false;};
 button.addEventListener("pointerdown",press);button.addEventListener("pointerup",release);button.addEventListener("pointercancel",release);button.addEventListener("lostpointercapture",release);button.addEventListener("pointerleave",release);
});
gameCanvas.addEventListener("click",()=>gameCanvas.requestPointerLock?.());
document.addEventListener("mousemove",event=>{if(document.pointerLockElement===gameCanvas&&!gameScreen.hidden)gamePlayer.angle+=event.movementX*.0025;});

const blockedPseudoTerms = [
 "merde","putain","put1","pute","connard","connasse","encule","enculer","enculee",
 "salope","salaud","fdp","ntm","niquer","batard","bordel","conasse",
 "fuck","fucker","fucking","shit","bitch","asshole","bastard","motherfucker",
 "cunt","dickhead","whore","slut","nigger","faggot","dumbass","piss"
];
function normalizePseudoForModeration(value){
 return String(value||"").normalize("NFKD").replace(/\p{M}/gu,"").toLowerCase()
  .replace(/0/g,"o").replace(/[1!|]/g,"i").replace(/3/g,"e")
  .replace(/4|@/g,"a").replace(/5|\$/g,"s").replace(/7/g,"t").replace(/8/g,"b")
  .replace(/[^a-z]/g,"");
}
function validatePlayerPseudo(value){
 const pseudo=String(value||"").trim().replace(/\s+/g," ");
 if(!pseudo)return "Veuillez saisir un pseudo.";
 if(pseudo.length<2||pseudo.length>20)return "Le pseudo doit contenir entre 2 et 20 caractères.";
 if(!/^[\p{L}\p{N} _.-]+$/u.test(pseudo))return "Caractères non autorisés dans le pseudo.";
 const normalized=normalizePseudoForModeration(pseudo);
 if(blockedPseudoTerms.some(term=>normalized.includes(normalizePseudoForModeration(term))))return "Ce pseudo contient un terme interdit. Choisissez un autre pseudo.";
 return null;
}
let pendingJoinNameResolve=null;
function requestJoinPlayerName(){
 const joinDialog=document.querySelector("#join-name-dialog"),joinInput=document.querySelector("#join-player-name"),joinError=document.querySelector("#join-name-error");
 if(!joinDialog||!joinInput)return Promise.resolve(null);
 return new Promise(resolve=>{pendingJoinNameResolve=resolve;joinInput.value="";if(joinError)joinError.textContent="";joinDialog.showModal();joinInput.focus();});
}
function finishJoinName(value){
 if(!pendingJoinNameResolve)return;
 const resolve=pendingJoinNameResolve;pendingJoinNameResolve=null;
 document.querySelector("#join-name-dialog")?.close();resolve(value);
}

function showMessage(message, isError = false) {
  note.textContent = message;
  note.style.color = isError ? "#ff9c9c" : "#aeb9b2";
}

function clearSoloTimer() {
  if (soloExpiryTimer !== null) {
    window.clearTimeout(soloExpiryTimer);
    soloExpiryTimer = null;
  }
}

function scheduleSoloExpiry(lobby) {
  clearSoloTimer();
  if (!lobby.expiresAt || lobby.status !== "waiting" ||
      !Array.isArray(lobby.playerUids) || lobby.playerUids.length !== 1) return;

  const expectedExpiry = lobby.expiresAt.toMillis();
  const delay = Math.max(0, expectedExpiry - Date.now());
  soloExpiryTimer = window.setTimeout(async () => {
    try {
      await expireSoloLobby(lobby.id, expectedExpiry);
    } catch (error) {
      console.error("Échec de suppression automatique du salon :", error);
    }
  }, Math.min(delay + 250, 2147483000));
}

async function showRoom(lobbyId, privateCode = null) {
  activeLobbyId = lobbyId;
  if (unsubscribeRoom) unsubscribeRoom();
  clearSoloTimer();

  activeRoom.hidden = false;
  publicPanel.hidden = true;
  createButton.disabled = true;
  roomCodeWrap.hidden = !privateCode;
  roomCode.textContent = privateCode || "";
  deleteRoomButton.hidden = true;
  leaveRoomButton.hidden = false;
  leaveRoomButton.disabled = false;
  leaveRoomButton.textContent = "Quitter le lobby";

  const currentUid = await getCurrentPlayerId();

  unsubscribeRoom = subscribeToLobby(lobbyId, (lobby) => {
    if (!lobby) {
      clearSoloTimer();
      roomDescription.textContent = "Ce lobby a été supprimé ou a expiré. Vous pouvez retourner aux salons.";
      leaveRoomButton.hidden = false;
      leaveRoomButton.disabled = false;
      leaveRoomButton.textContent = "Retour aux salons";
      deleteRoomButton.hidden = true;
      return;
    }

    const isHost = lobby.hostUid === currentUid;
    if (lobby.status === "in_progress") {
      if (typeof lobby.creatureUid === "string") creatureUid = lobby.creatureUid;
      if (rouletteLobbyId !== lobby.id) {
        rouletteLobbyId = lobby.id;
        playCreatureRoulette(lobby).then(() => showGameScreen(lobby));
      }
      return;
    }
    stopGameScreen();
    roomHost.textContent = lobby.hostName || "Joueur";
    lobbySceneName.textContent = (lobby.hostName || "SALON").toUpperCase() + "'S ROOM";
    lobbySceneCode.textContent = lobby.visibility === "private" ? lobby.id : "PUBLIC";
    const ids = Array.isArray(lobby.playerUids) ? lobby.playerUids : [];
    const names = lobby.playerNames && typeof lobby.playerNames === "object" ? lobby.playerNames : {};
    lobbyReadyCount.textContent = ids.length + "/8 JOUEURS";
    lobbyPlayerSlots.replaceChildren();
    for (let i = 0; i < 8; i++) {
      const uid = ids[i];
      const isPresent = Boolean(uid);
      const isPlayerHost = isPresent && uid === lobby.hostUid;
      const isCurrentPlayer = isPresent && uid === currentUid;
      const card = document.createElement("div");
      card.className = "lobby-player-card"
        + (isPlayerHost ? " is-host" : "")
        + (isCurrentPlayer ? " is-current-player" : "")
        + (!isPresent ? " is-empty" : "");
      const name = document.createElement("span");
      name.className = "lobby-player-name";
      const savedName = isPresent && typeof names[uid] === "string" ? names[uid].trim() : "";
      name.textContent = isPresent
        ? (savedName || (isPlayerHost ? lobby.hostName : "") || "Joueur " + (i + 1))
        : "EN ATTENTE";
      name.title = name.textContent;
      const state = document.createElement("span");
      state.className = "lobby-player-state";
      state.textContent = !isPresent ? "PLACE LIBRE" : isPlayerHost ? "HÔTE" : isCurrentPlayer ? "VOUS" : "CONNECTÉ";
      const avatar = document.createElement("span");
      avatar.className = "lobby-avatar";
      card.append(name, state, avatar);
      lobbyPlayerSlots.append(card);
    }
    roomCount.textContent = `${ids.length}/8`;
    roomStatus.textContent = lobby.status === "waiting" ? "EN ATTENTE" :
      lobby.status === "in_progress" ? "EN PARTIE" : "FERMÉ";
    roomDescription.textContent = lobby.status === "waiting"
      ? (isHost
        ? "Vous pouvez démarrer dès que 3 joueurs sont présents. Vous n'avez pas besoin d'attendre 8 joueurs."
        : "En attente du démarrage par l'hôte…")
      : lobby.status === "in_progress"
        ? "La partie a été démarrée par l'hôte."
        : "Ce lobby a été fermé par son hôte.";

    deleteRoomButton.hidden = !isHost;
    startGameButton.hidden = !(isHost && lobby.status === "waiting");
    startGameButton.disabled = (lobby.playerCount || 1) < 3;
    startGameButton.textContent = (lobby.playerCount || 1) < 3
      ? `Démarrer la partie (3 joueurs minimum)`
      : "Démarrer la partie";
    leaveRoomButton.hidden = isHost;
    if (lobby.status === "closed") {
      leaveRoomButton.hidden = false;
      leaveRoomButton.disabled = true;
      leaveRoomButton.textContent = "Lobby fermé";
      deleteRoomButton.hidden = !isHost;
      clearSoloTimer();
      return;
    }

    if (isHost) scheduleSoloExpiry(lobby);
    else clearSoloTimer();
  }, (error) => {
    console.error("Lobby listener:", error);
    roomDescription.textContent = "Impossible de suivre ce lobby.";
  });

  window.scrollTo({ top: 0, behavior: "smooth" });
}

function hideRoom() {
  clearSoloTimer();
  if (unsubscribeRoom) unsubscribeRoom();
  unsubscribeRoom = null;
  activeLobbyId = null;
  activeRoom.hidden = true;
  publicPanel.hidden = false;
  createButton.disabled = false;
}

function renderLobbies(lobbies) {
  lobbyList.replaceChildren();
  if (!lobbies.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    const symbol = document.createElement("span");
    symbol.className = "empty-symbol";
    symbol.textContent = "⌁";
    const message = document.createElement("p");
    message.textContent = "Aucun salon public disponible.";
    const detail = document.createElement("small");
    detail.textContent = "Créez une partie ou revenez un peu plus tard.";
    empty.append(symbol, message, detail);
    lobbyList.append(empty);
    return;
  }

  for (const lobby of lobbies) {
    const card = document.createElement("article");
    card.className = "lobby-card";
    card.tabIndex = (lobby.playerCount || 1) >= 8 ? -1 : 0;
    card.setAttribute("role", "button");
    card.setAttribute("aria-label", `Rejoindre le salon de ${lobby.hostName || "ce joueur"}`);
    const isFull = (lobby.playerCount || 1) >= 8;
    card.classList.toggle("is-full", isFull);
    const info = document.createElement("div");
    info.className = "lobby-info";
    const name = document.createElement("strong");
    name.textContent = lobby.hostName || "Joueur";
    const meta = document.createElement("small");
    meta.textContent = "Salon public";
    info.append(name, meta);

    const count = document.createElement("span");
    count.className = "lobby-count";
    count.textContent = `${lobby.playerCount || 1} / 8`;

    const status = document.createElement("span");
    status.className = "lobby-status";
    const inProgress = lobby.status === "in_progress";
    status.classList.toggle("is-in-progress", inProgress);
    status.textContent = inProgress ? "En cours" : "En attente";

    const join = document.createElement("button");
    join.className = "button button-secondary";
    join.type = "button";
    join.setAttribute("aria-label", `Rejoindre ${lobby.hostName || "ce salon"}`);
    join.textContent = "›";
    join.disabled = isFull;
    const enterLobby = async () => {
      if (isFull || card.dataset.joining === "true") return;
      card.dataset.joining = "true";
      join.disabled = true;
      card.classList.add("is-joining");
      try {
        const playerName=await requestJoinPlayerName();
        if(!playerName)return;
        await joinLobby(lobby.id,playerName);
        await showRoom(lobby.id);
      } catch (error) {
        window.alert(error.message || "Impossible de rejoindre ce salon.");
      } finally {
        card.dataset.joining = "false";
        card.classList.remove("is-joining");
        join.disabled = isFull;
      }
    };
    card.addEventListener("click", event => {
      if (event.target.closest("button")) return;
      enterLobby();
    });
    card.addEventListener("keydown", event => {
      if (event.key !== "Enter" && event.key !== " ") return;
      if (event.target.closest("button")) return;
      event.preventDefault();
      enterLobby();
    });
    join.addEventListener("click", event => {
      event.stopPropagation();
      enterLobby();
    });
    card.append(info, count, status, join);
    lobbyList.append(card);
  }
}

function showEmptyError(message) {
  lobbyList.replaceChildren();
  const empty = document.createElement("div");
  empty.className = "empty-state";
  const p = document.createElement("p");
  p.textContent = message;
  empty.append(p);
  lobbyList.append(empty);
}

async function startLobbyListener() {
  try {
    await playerReady;
    await clearStalePlayerRoom();
  } catch (error) {
    console.error("Firebase anonymous sign-in failed:", error);
    showEmptyError("Connexion Firebase impossible. Vérifiez que l'authentification anonyme est activée.");
    return;
  }
  if (unsubscribeLobbies) unsubscribeLobbies();
  refreshButton.disabled = true;
  unsubscribeLobbies = subscribeToPublicLobbies(renderLobbies, (error) => {
    console.error("Firestore lobbies:", error);
    showEmptyError("Impossible de charger les salons. Vérifiez les règles Firestore.");
  });
  window.setTimeout(() => { refreshButton.disabled = false; }, 700);
}

document.querySelector("#join-name-form")?.addEventListener("submit",event=>{
 event.preventDefault();
 const input=document.querySelector("#join-player-name"),error=document.querySelector("#join-name-error");
 const pseudo=String(input?.value||"").trim().replace(/\s+/g," ");
 const message=validatePlayerPseudo(pseudo);
 if(message){if(error)error.textContent=message;input?.focus();return;}
 finishJoinName(pseudo);
});
document.querySelector("#cancel-join-name")?.addEventListener("click",()=>finishJoinName(null));
document.querySelector("#join-name-dialog")?.addEventListener("cancel",event=>{event.preventDefault();finishJoinName(null);});

createButton.addEventListener("click", () => {
  form.reset();
  showMessage("Choisissez un pseudo et le type de salon.");
  dialog.showModal();
});

refreshButton.addEventListener("click", startLobbyListener);

joinPrivateButton.addEventListener("click", async () => {
  const code = window.prompt("Saisissez le code du salon privé :");
  if (!code) return;
  try {
    const id = code.trim().toUpperCase();
    const playerName=await requestJoinPlayerName();
    if(!playerName)return;
    await joinLobby(id,playerName);
    await showRoom(id);
  } catch (error) {
    window.alert(error.message || "Impossible de rejoindre ce salon privé.");
  }
});


async function returnToSiteHome(){
 if(!activeLobbyId||leavingRoom)return;
 leavingRoom=true;
 if(exitGameButton)exitGameButton.disabled=true;
 if(leaveRoomButton)leaveRoomButton.disabled=true;
 const endHome=document.querySelector("#game-end-home");
 if(endHome)endHome.disabled=true;
 try{
  await leaveLobby(activeLobbyId);
  stopGameScreen();
  hideRoom();
  window.scrollTo({top:0,behavior:"smooth"});
 }catch(error){
  console.error("Retour à l’accueil :",error);
  window.alert(error.message||"Impossible de quitter le salon.");
 }finally{
  leavingRoom=false;
  if(exitGameButton)exitGameButton.disabled=false;
  if(leaveRoomButton)leaveRoomButton.disabled=false;
  if(endHome)endHome.disabled=false;
 }
}
exitGameButton?.addEventListener("click",returnToSiteHome);
document.querySelector("#game-end-home")?.addEventListener("click",returnToSiteHome);

let replayingGame=false;
document.querySelector("#game-end-replay")?.addEventListener("click",async()=>{
 if(!activeGameLobbyId||replayingGame)return;
 replayingGame=true;
 const replayButton=document.querySelector("#game-end-replay");
 if(replayButton)replayButton.disabled=true;
 try{
  const previousLobbyId=activeGameLobbyId;
  const replay=await createOrJoinReplayLobby(previousLobbyId);
  stopGameScreen();
  await showRoom(replay.id,replay.accessCode);
  startLobbyListener();
 }catch(error){
  console.error("Rejouer :",error);
  window.alert(error.message||"Impossible de créer ou rejoindre le salon de revanche.");
 }finally{
  replayingGame=false;
  if(replayButton)replayButton.disabled=false;
 }
});

leaveRoomButton.addEventListener("click", async () => {
  if (!activeLobbyId || leavingRoom) return;
  leavingRoom = true;
  leaveRoomButton.disabled = true;
  try {
    await leaveLobby(activeLobbyId);
    stopGameScreen();
    hideRoom();
  } catch (error) {
    window.alert(error.message || "Impossible de quitter le lobby.");
  } finally {
    leavingRoom = false;
    leaveRoomButton.disabled = false;
  }
});

startGameButton.addEventListener("click", async () => {
  if (!activeLobbyId || startGameButton.disabled) return;
  startGameButton.disabled = true;
  try {
    await startLobbyGame(activeLobbyId);
  } catch (error) {
    window.alert(error.message || "Impossible de démarrer la partie.");
  } finally {
    startGameButton.disabled = false;
  }
});

deleteRoomButton.addEventListener("click", async () => {
  if (!activeLobbyId || deletingRoom) return;
  const confirmed = window.confirm("Supprimer définitivement votre salon ? Tous les joueurs en seront déconnectés.");
  if (!confirmed) return;

  deletingRoom = true;
  deleteRoomButton.disabled = true;
  try {
    await deleteHostedLobby(activeLobbyId);
    hideRoom();
  } catch (error) {
    window.alert(error.message || "Impossible de supprimer ce salon.");
  } finally {
    deletingRoom = false;
    deleteRoomButton.disabled = false;
  }
});

form.addEventListener("submit", async (event) => {
  if (event.submitter?.value !== "create") return;
  event.preventDefault();

  const playerName=playerNameInput.value.trim().replace(/\s+/g," ");
  const pseudoError=validatePlayerPseudo(playerName);
  if(pseudoError){showMessage(pseudoError,true);playerNameInput.focus();return;}

  const submit = document.querySelector("#confirm-create");
  submit.disabled = true;
  showMessage("Création du salon…");

  try {
    const result = await createLobby({
      playerName,
      isPrivate: privateCheckbox.checked
    });
    dialog.close();
    await showRoom(result.id, result.accessCode);
    startLobbyListener();
  } catch (error) {
    console.error(error);
    showMessage(error.message || "Échec de création. Vérifiez les règles Firestore.", true);
  } finally {
    submit.disabled = false;
  }
});

startLobbyListener();
console.info("Chuchotements dans le Noir — initialisation Firebase.");


openSettingsButton?.addEventListener("click", () => {
  settingsNote.textContent = "";
  settingsDialog.showModal();
});
closeSettingsButton?.addEventListener("click", () => settingsDialog.close());
settingsDialog?.addEventListener("click", (event) => {
  if (event.target === settingsDialog) settingsDialog.close();
});
resetAccountButton?.addEventListener("click", async () => {
  const confirmed = window.confirm("Attention : votre compte anonyme actuel sera supprimé définitivement. Un nouveau compte sera créé. Continuer ?");
  if (!confirmed) return;
  resetAccountButton.disabled = true;
  settingsNote.textContent = "Suppression de l'ancien compte et création du nouveau…";
  try {
    await prepareAccountReset();
    await recreateAnonymousAccount();
    window.location.reload();
  } catch (error) {
    console.error("Réinitialisation du compte impossible :", error);
    settingsNote.textContent = error.code === "auth/requires-recent-login"
      ? "Firebase demande une reconnexion avant de supprimer ce compte. Rechargez la page puis réessayez."
      : (error.message || "Impossible de réinitialiser le compte. Réessayez.");
    resetAccountButton.disabled = false;
  }
});
