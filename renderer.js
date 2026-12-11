import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, 400 / 440, 0.1, 100);
camera.position.z = 6.8;

const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
renderer.setSize(400, 440);
renderer.setPixelRatio(window.devicePixelRatio);
document.body.appendChild(renderer.domElement);

scene.add(new THREE.AmbientLight(0xffffff, 1.4));
const dirLight = new THREE.DirectionalLight(0xffffff, 1.5);
dirLight.position.set(5, 10, 7);
scene.add(dirLight);

const pet = new THREE.Group();
scene.add(pet);

const faceOverlay = new THREE.Group();
faceOverlay.visible = false;
pet.add(faceOverlay);

let currentModel = null;
let mixer = null;
let wings = [];
const clock = new THREE.Clock();
const loader = new GLTFLoader();

let currentMob = localStorage.getItem('mob') || 'Bee';
const switchBtn = document.getElementById('switch-mob');
const chatInput = document.getElementById('chat-input');

function updateMobUI() {
  const next = currentMob === 'Bee' ? 'Axolotl' : 'Bee';
  switchBtn.textContent = `Switch mob → ${next}`;
  chatInput.placeholder = `Ask ${currentMob} anything...`;
}

function loadMob(mobName) {
  const file = mobName === 'Axolotl' ? './assets/axolotl.glb' : './assets/bee.glb';
  loader.load(
    file,
    (gltf) => {
      if (currentModel) pet.remove(currentModel);
      faceOverlay.clear();
      wings = [];
      mixer = null;

      const model = gltf.scene;
      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3()).length();
      model.scale.setScalar(4.8 / (size || 1));
      model.rotation.y = mobName === 'Axolotl' ? Math.PI / 2 : Math.PI;

      box.setFromObject(model);
      model.position.sub(box.getCenter(new THREE.Vector3()));
      box.setFromObject(model);

      const faceSize = box.getSize(new THREE.Vector3());
      const faceZ = box.max.z + 0.03;

      const cheekMat = new THREE.MeshBasicMaterial({ color: 0xffb6d9 });
      const cheekGeo = new THREE.BoxGeometry(faceSize.x * 0.17, faceSize.y * 0.1, 0.04);
      const leftCheek = new THREE.Mesh(cheekGeo, cheekMat);
      leftCheek.position.set(-faceSize.x * 0.24, -faceSize.y * 0.08, faceZ);
      const rightCheek = leftCheek.clone();
      rightCheek.position.x = faceSize.x * 0.24;
      faceOverlay.add(leftCheek, rightCheek);

      const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1a1a1a });
      const eyeGeo = new THREE.BoxGeometry(faceSize.x * 0.14, faceSize.y * 0.06, 0.05);
      [-1, 1].forEach((side) => {
        const eye = new THREE.Mesh(eyeGeo, eyeMat);
        eye.position.set(side * faceSize.x * 0.2, faceSize.y * 0.1, faceZ);
        eye.rotation.z = side * 0.25;
        faceOverlay.add(eye);
      });

      model.traverse((node) => {
        if (node.isMesh && node.material?.map) {
          node.material.map.magFilter = THREE.NearestFilter;
          node.material.map.minFilter = THREE.NearestFilter;
        }
        if (node.name && node.name.toLowerCase().includes('wing')) wings.push(node);
      });

      currentModel = model;
      pet.add(model);
      if (gltf.animations.length > 0) {
        mixer = new THREE.AnimationMixer(model);
        mixer.clipAction(gltf.animations[0]).play();
      }
      currentMob = mobName;
      localStorage.setItem('mob', mobName);
      updateMobUI();
    },
    undefined,
    () => showBubble(`Put ${mobName.toLowerCase()}.glb in assets/ first!`, 4000)
  );
}

updateMobUI();
loadMob(currentMob);

let isActive = true;
let cursorLook = { x: 0, y: 0, vx: 0 };
let spinRemaining = 0;
let petReactionTimer = 0;
let bounceBoost = 0;

const bubble = document.getElementById('speech-bubble');
const chatBox = document.getElementById('chat-box');
const menu = document.getElementById('mob-menu');

function spawnHeart() {
  const x = 200 + (Math.random() * 80 - 40);
  const y = 175 + (Math.random() * 20 - 10);
  const el = document.createElement('div');
  el.className = 'heart';
  el.textContent = '♥';
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1100);
}

function triggerPetReaction() {
  spinRemaining = Math.PI * 2;
  petReactionTimer = 140;
  bounceBoost = 0.22;
  faceOverlay.visible = true;
  for (let i = 0; i < 6; i++) setTimeout(spawnHeart, i * 95);
  if (bubble.style.display !== 'block') {
    showBubble(currentMob === 'Axolotl' ? 'blub~ ♥' : 'bzz~ ♥', 2200);
  }
}

function showBubble(text, duration = 8000) {
  bubble.textContent = text;
  bubble.style.display = 'block';
  clearTimeout(bubble._timer);
  bubble._timer = setTimeout(() => (bubble.style.display = 'none'), duration);
}

function openChat() {
  menu.style.display = 'none';
  window.petAPI.setPaused(true);
  chatBox.style.display = 'flex';
  chatInput.focus();
}

function closeChat() {
  chatBox.style.display = 'none';
  window.petAPI.setPaused(false);
}


let awaitingKey = false;
(async () => {
  const hasKey = await window.petAPI.hasApiKey();
  if (!hasKey) {
    awaitingKey = true;
    chatInput.placeholder = "Paste Gemini API key (from aistudio.google.com)...";
    openChat();
    showBubble("Hi! Paste your free Gemini API key below to wake me up 🐝", 15000);
  }
})();

document.getElementById("show-controls").onclick = () => {
  menu.style.display = "none";
  showBubble(
    "Controls:\n• 1-Click: Ask anything\n• Drag: Move me\n• Double-Click: Pet me ♥\n• Right-Click: Switch mob / Quit\n• Ctrl+Alt+B: On / Off",
    12000
  );
};

async function sendQuestion() {
  if (awaitingKey) {
    const k = chatInput.value.trim();
    if (!k) return;
    await window.petAPI.saveApiKey(k);
    awaitingKey = false;
    chatInput.value = "";
    updateMobUI();
    closeChat();
    showBubble("All set! Click me anytime to ask anything 🐝", 6000);
    return;
  }
  const q = chatInput.value.trim();
  if (!q) return;
  chatInput.value = '';
  closeChat();
  showBubble(currentMob === 'Axolotl' ? 'Thinking... 🩷' : 'Thinking... 🐝', 15000);
  const reply = await window.petAPI.askAssistant(q, currentMob);
  showBubble(reply, 12000);
}

document.getElementById('chat-send').onclick = sendQuestion;
chatInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') sendQuestion();
  if (e.key === 'Escape') closeChat();
});

switchBtn.onclick = () => {
  menu.style.display = 'none';
  const next = currentMob === 'Bee' ? 'Axolotl' : 'Bee';
  loadMob(next);
  spinRemaining = Math.PI * 2;
};

let mouseDown = false;
let didDrag = false;
let startScreen = { x: 0, y: 0 };
let clickTimer = null;

renderer.domElement.addEventListener('mousedown', (e) => {
  if (e.button !== 0) return;
  menu.style.display = 'none';
  mouseDown = true;
  didDrag = false;
  startScreen = { x: e.screenX, y: e.screenY };
});

window.addEventListener('mousemove', (e) => {
  if (!mouseDown) return;
  if (!didDrag && Math.hypot(e.screenX - startScreen.x, e.screenY - startScreen.y) > 5) {
    didDrag = true;
    window.petAPI.dragStart();
  }
});

window.addEventListener('mouseup', () => {
  if (!mouseDown) return;
  mouseDown = false;
  if (didDrag) {
    window.petAPI.dragEnd();
  } else {
    if (clickTimer) {
      clearTimeout(clickTimer);
      clickTimer = null;
      triggerPetReaction();
    } else {
      clickTimer = setTimeout(() => {
        clickTimer = null;
        if (chatBox.style.display === 'flex') closeChat();
        else openChat();
      }, 240);
    }
  }
});

renderer.domElement.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  menu.style.left = `${Math.min(e.clientX, 195)}px`;
  menu.style.top = `${Math.min(e.clientY, 320)}px`;
  menu.style.display = 'block';
});

document.getElementById('ask-screen').onclick = async () => {
  menu.style.display = 'none';
  showBubble('Looking... 👀', 8000);
  const comment = await window.petAPI.analyzeScreen(currentMob);
  if (comment) showBubble(comment, 7000);
};
document.getElementById('quit-app').onclick = () => window.petAPI.quitApp();

window.petAPI.onCursorPos((data) => { cursorLook = data; });
window.petAPI.onSetActive((active) => {
  isActive = active;
  if (active) requestAnimationFrame(animate);
});

setInterval(async () => {
  if (!isActive || chatBox.style.display === 'flex') return;
  const comment = await window.petAPI.analyzeScreen(currentMob);
  if (comment) showBubble(comment, 6000);
}, 1500000);

function animate(t) {
  if (!isActive) return;
  requestAnimationFrame(animate);
  if (mixer) mixer.update(clock.getDelta());

  if (petReactionTimer > 0) {
    petReactionTimer--;
    if (petReactionTimer === 0) faceOverlay.visible = false;
  }

  bounceBoost *= 0.92;
  pet.scale.set(
    1 - bounceBoost * 0.15,
    1 + Math.sin(t * 0.011) * 0.05 + bounceBoost,
    1 - bounceBoost * 0.15
  );
  pet.position.y = Math.sin(t * 0.006) * 0.18;

  wings.forEach((w, i) => {
    w.rotation.z = Math.sin(t * 0.05) * 0.45 * (i % 2 === 0 ? 1 : -1);
  });

  if (spinRemaining > 0.05) {
    const step = spinRemaining * 0.16;
    pet.rotation.y += step;
    spinRemaining -= step;
  } else {
    const lookX = THREE.MathUtils.clamp(cursorLook.x, -1.5, 1.5);
    const swimWiggle = currentMob === 'Axolotl' ? Math.sin(t * 0.008) * 0.14 : 0;
    const targetYaw = cursorLook.vx * 0.08 + lookX * 0.4 + swimWiggle;
    pet.rotation.y = THREE.MathUtils.lerp(pet.rotation.y, targetYaw, 0.08);
  }

  const lookY = THREE.MathUtils.clamp(cursorLook.y, -1.5, 1.5);
  pet.rotation.x = THREE.MathUtils.lerp(pet.rotation.x, -lookY * 0.25 + Math.sin(t * 0.005) * 0.06, 0.08);
  pet.rotation.z = THREE.MathUtils.lerp(pet.rotation.z, -cursorLook.vx * 0.05, 0.08);

  renderer.render(scene, camera);
}
requestAnimationFrame(animate);
