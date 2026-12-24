const scene = document.querySelector('#room-scene');
const camera = document.querySelector('#main-camera');
const enterButton = document.querySelector('#enter-vr');
const exitButton = document.querySelector('#exit-vr');
const recenterButton = document.querySelector('#recenter');
const statusText = document.querySelector('#status');

const ORIGINAL = {
  chair: '#b59a7d',
  wall: '#e9e1d7',
  feature: '#c9b39b',
  leftX: 0,
  rightX: 0,
  z: 0
};

function setChairColor(color) {
  document.querySelectorAll('.chair-color').forEach(el => {
    el.setAttribute('color', color);
  });
}

function setWallColor(color) {
  ['#back-wall', '#left-wall', '#right-wall'].forEach(id => {
    document.querySelector(id).setAttribute('color', color);
  });
  // Keep the TV feature-wall finish as its own separate material.
}

function setLayout(layout) {
  const offset = layout === 'B' ? -0.65 : 0;
  document.querySelector('#left-chair')
    .setAttribute('position', `0 0 ${offset}`);
  document.querySelector('#right-chair')
    .setAttribute('position', `0 0 ${offset}`);
}

function resetRoom() {
  setChairColor(ORIGINAL.chair);
  setWallColor(ORIGINAL.wall);
  document.querySelector('#back-wall')
    .setAttribute('color', ORIGINAL.wall);
  document.querySelector('#left-wall')
    .setAttribute('color', ORIGINAL.wall);
  document.querySelector('#right-wall')
    .setAttribute('color', ORIGINAL.wall);
  setLayout('A');
  statusText.textContent =
    'Design reset to the original colors and Layout A.';
}

// VR stereo rendering: render the scene twice, once for each eye.
let stereoActive = false;
let renderer, originalRender, stereoCamera;
let savedCameraRotation = null;
let orientationReference = null;
let latestOrientation = null;
let resizeHandler = null;

function updateLensMask() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const radius = Math.min(w / 4, h / 2) * 0.88;
  const left = document.querySelector('#left-lens-hole');
  const right = document.querySelector('#right-lens-hole');
  left.setAttribute('cx', w * 0.25);
  left.setAttribute('cy', h * 0.5);
  left.setAttribute('r', radius);
  right.setAttribute('cx', w * 0.75);
  right.setAttribute('cy', h * 0.5);
  right.setAttribute('r', radius);
}

function orientationHandler(event) {
  if (
    event.alpha == null ||
    event.beta == null ||
    event.gamma == null
  ) {
    return;
  }
  const T = AFRAME.THREE;
  const rad = T.MathUtils.degToRad;
  const euler = new T.Euler();
  const screenAngle =
    screen.orientation?.angle ?? window.orientation ?? 0;
  const screenQuaternion = new T.Quaternion().setFromAxisAngle(
    new T.Vector3(0, 0, 1),
    -rad(screenAngle)
  );
  const cameraFix = new T.Quaternion(
    -Math.sqrt(0.5),
    0,
    0,
    Math.sqrt(0.5)
  );
  euler.set(
    rad(event.beta),
    rad(event.alpha),
    -rad(event.gamma),
    'YXZ'
  );
  latestOrientation = new T.Quaternion()
    .setFromEuler(euler)
    .multiply(cameraFix)
    .multiply(screenQuaternion);

  if (!orientationReference) {
    orientationReference = latestOrientation.clone();
    statusText.textContent =
      'Phone tracking active. Move your phone gently.';
  }
  const delta = orientationReference
    .clone()
    .invert()
    .multiply(latestOrientation);
  camera.object3D.quaternion
    .copy(savedCameraRotation)
    .multiply(delta);
}

function installStereoRenderer() {
  const T = AFRAME.THREE;
  renderer = scene.renderer;
  stereoCamera = new T.StereoCamera();
  stereoCamera.eyeSep = 0.064;
  stereoCamera.aspect = 0.5;
  originalRender = renderer.render.bind(renderer);

  renderer.render = function(world, activeCamera) {
    if (!stereoActive || activeCamera !== scene.camera) {
      return originalRender(world, activeCamera);
    }
    activeCamera.updateMatrixWorld(true);
    stereoCamera.update(activeCamera);
    const size = renderer.getSize(new T.Vector2());
    const halfWidth = Math.floor(size.x / 2);
    const height = size.y;

    renderer.setScissorTest(true);
    renderer.setViewport(0, 0, halfWidth, height);
    renderer.setScissor(0, 0, halfWidth, height);
    originalRender(world, stereoCamera.cameraL);

    renderer.setViewport(
      halfWidth,
      0,
      size.x - halfWidth,
      height
    );
    renderer.setScissor(
      halfWidth,
      0,
      size.x - halfWidth,
      height
    );
    originalRender(world, stereoCamera.cameraR);

    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, size.x, height);
  };
}

scene.addEventListener('loaded', () => {
  installStereoRenderer();
}, { once: true });

async function startVR() {
  if (!window.isSecureContext) {
    statusText.textContent =
      'Please open the published page using HTTPS to use phone sensors.';
    return;
  }
  if (!window.DeviceOrientationEvent) {
    statusText.textContent =
      'This browser does not provide device orientation tracking.';
    return;
  }
  try {
    if (
      typeof DeviceOrientationEvent.requestPermission === 'function'
    ) {
      const permission =
        await DeviceOrientationEvent.requestPermission();
      if (permission !== 'granted') {
        statusText.textContent =
          'Motion permission was not granted.';
        return;
      }
    }
  } catch (error) {
    statusText.textContent =
      'Could not get motion permission. Check browser settings.';
    return;
  }
  if (!renderer || !originalRender) {
    statusText.textContent =
      'The 3D scene is still loading. Please try again in a moment.';
    return;
  }
  savedCameraRotation = camera.object3D.quaternion.clone();
  orientationReference = null;
  latestOrientation = null;
  camera.setAttribute('look-controls', 'enabled', false);
  camera.setAttribute('wasd-controls', 'enabled', false);

  stereoActive = true;
  document.body.classList.add('stereo-mode');
  updateLensMask();
  enterButton.hidden = true;
  exitButton.hidden = false;
  recenterButton.hidden = false;
  statusText.textContent =
    'VR split view active. Hold your phone horizontally.';
  window.addEventListener(
    'deviceorientation',
    orientationHandler,
    true
  );
  resizeHandler = () => {
    updateLensMask();
    if (renderer) {
      renderer.setSize(
        window.innerWidth,
        window.innerHeight
      );
    }
  };
  window.addEventListener('resize', resizeHandler);
  if (screen.orientation?.lock) {
    screen.orientation.lock('landscape').catch(() => {});
  }
}

function recenterVR() {
  if (latestOrientation) {
    orientationReference = latestOrientation.clone();
    statusText.textContent = 'View recentered.';
  } else {
    statusText.textContent =
      'Waiting for phone orientation data before recentering.';
  }
}

function exitVR() {
  stereoActive = false;
  document.body.classList.remove('stereo-mode');
  window.removeEventListener(
    'deviceorientation',
    orientationHandler,
    true
  );
  if (resizeHandler) {
    window.removeEventListener('resize', resizeHandler);
  }
  resizeHandler = null;
  if (savedCameraRotation) {
    camera.object3D.quaternion.copy(savedCameraRotation);
  }
  camera.setAttribute('look-controls', 'enabled', true);
  camera.setAttribute('wasd-controls', 'enabled', false);
  enterButton.hidden = false;
  exitButton.hidden = true;
  recenterButton.hidden = true;
  statusText.textContent = 'Normal view.';
  if (renderer) {
    renderer.setSize(
      scene.canvas.clientWidth,
      scene.canvas.clientHeight
    );
  }
}

enterButton.addEventListener('click', startVR);
recenterButton.addEventListener('click', recenterVR);
exitButton.addEventListener('click', exitVR);

// Mouse drag controls for VR mode
let isDragging = false;
let previousMouseX = 0;
let previousMouseY = 0;
let mouseYaw = 0;
let mousePitch = 0;

document.addEventListener('mousedown', function(event) {
  if (!stereoActive || event.button !== 0) return;
  // Don't start dragging when clicking the control panel
  if (event.target.closest('#control-panel')) return;
  isDragging = true;
  previousMouseX = event.clientX;
  previousMouseY = event.clientY;
});

document.addEventListener('mousemove', function(event) {
  if (!stereoActive || !isDragging) return;
  const deltaX = event.clientX - previousMouseX;
  const deltaY = event.clientY - previousMouseY;
  mouseYaw -= deltaX * 0.003;
  mousePitch -= deltaY * 0.003;
  mousePitch = Math.max(
    -Math.PI / 2,
    Math.min(Math.PI / 2, mousePitch)
  );
  previousMouseX = event.clientX;
  previousMouseY = event.clientY;
  camera.object3D.rotation.set(
    mousePitch,
    mouseYaw,
    0,
    'YXZ'
  );
});

document.addEventListener('mouseup', function() {
  isDragging = false;
});

document.addEventListener('mouseleave', function() {
  isDragging = false;
});
