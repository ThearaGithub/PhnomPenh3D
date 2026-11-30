// --- touch (mobile) ---
const addTouch = () => {
  const dpad = document.createElement('div');
  dpad.style.position = 'absolute';
  dpad.style.bottom = '120px';
  dpad.style.left = 'calc(50% - 80px)';
  dpad.style.width = '160px';
  dpad.style.height = '160px';
  dpad.style.background = 'rgba(10,12,14,.7)';
  dpad.style.borderRadius = '50%';
  dpad.style.touchAction = 'none';
  dpad.style.userSelect = 'none';
  dpad.style.transition = 'opacity .2s';
  // up
  const du = document.createElement('div');
  du.style.position = 'absolute';
  du.style.top = '4px';
  du.style.left = '80px';
  du.style.width = '40px';
  du.style.height = '40px';
  du.style.background = 'rgba(255,255,255,.3)';
  du.style.borderRadius = '50';
  du.onmousedown = du.ontouchstart = (e) => { e.preventDefault(); dir.z -= 1; };
  du.onmouseup = du.onmouseout = du.onmouseleave = () => { dir.z += 1; };
  dpad.append(du);
  // down
  const dd = du.cloneNode(true);
  dd.style.position = 'absolute';
  dd.style.top = 'unset';
  dd.style.bottom = '4px';
  dd.style.left = '80px';
  dd.onmousedown = dd.ontouchstart = (e) => { e.preventDefault(); dir.z += 1; };
  dd.onmouseup = dd.onmouseout = dd.onmouseleave = () => { dir.z -= 1; };
  dpad.append(dd);
  // left
  const dl = du.cloneNode(true);
  dl.style.position = 'absolute';
  dl.style.top = '80px';
  dl.style.left = '4px';
  dl.onmousedown = dl.ontouchstart = (e) => { e.preventDefault(); dir.x -= 1; };
  dl.onmouseup = dl.onmouseout = dl.onmouseleave = () => { dir.x += 1; };
  dpad.append(dl);
  // right
  const dr = dl.cloneNode(true);
  dr.style.position = 'absolute';
  dr.style.top = '80px';
  dr.style.left = 'unset';
  dr.style.right = '4px';
  dr.onmousedown = dr.ontouchstart = (e) => { e.preventDefault(); dir.x += 1; };
  dr.onmouseup = dr.onmouseout = dr.onmouseleave = () => { dir.x -= 1; };
  dpad.append(dr);
  document.body.append(dpad);

  // touch rotate - fixed to prevent random camera movement
  let lastClientX = 0;
  let lastClientY = 0;
  const onTouchStart = (e) => {
    lastClientX = e.clientX;
    lastClientY = e.clientY;
  };
  const onTouchMove = (e) => {
    const clientX = e.clientX;
    const clientY = e.clientY;
    const deltaX = clientX - lastClientX;
    const deltaY = clientY - lastClientY;
    // Only rotate if there's significant movement (deadzone)
    if (Math.abs(deltaX) > 2 && Math.abs(deltaY) > 2) {
      yaw -= deltaX * 0.0022;
      pitch = Math.max(-1.5, Math.min(1.5, pitch - deltaY * 0.0022));
    }
    lastClientX = clientX;
    lastClientY = clientY;
  };
  const onTouchEnd = () => {
    lastClientX = 0;
    lastClientY = 0;
  };
  addEventListener('touchstart', onTouchStart);
  addEventListener('touchmove', onTouchMove);
  addEventListener('touchend', onTouchEnd);
  addEventListener('pointerup', onTouchEnd);
  addEventListener('pointercancel', onTouchEnd);
};

// --- keyboard (desktop + fallback) ---