// js/camera.js
const Camera = (() => {
  let angleX = 25, angleY = 30, distance = 4.5;
  let lx = 0, ly = 0;

  let _mouseDown = false;
  let _startX = 0, _startY = 0;
  let _dragged = false;

  function init(canvas) {
    canvas.addEventListener('mousedown', e => {
      _mouseDown = true;
      _dragged   = false;
      _startX = lx = e.clientX;
      _startY = ly = e.clientY;
    });

    canvas.addEventListener('mousemove', e => {
      if (!_mouseDown) return;
      const dx = e.clientX - _startX, dy = e.clientY - _startY;
      if (Math.hypot(dx, dy) > 4) _dragged = true;
      if (!_dragged) return;
      angleY += (e.clientX - lx) * 0.4;
      angleX += (e.clientY - ly) * 0.4;
      angleX  = Math.max(-89, Math.min(89, angleX));
      lx = e.clientX;
      ly = e.clientY;
    });

   canvas.addEventListener('mouseup', () => {
      _mouseDown = false;
      // delay reset so main.js mouseup can still read wasDragged()
      setTimeout(() => { _dragged = false; }, 0);
    });

    canvas.addEventListener('mouseleave', () => {
      _mouseDown = false;
      _dragged = false;
    });

    canvas.addEventListener('wheel', e => {
      distance = Math.max(1.5, Math.min(10, distance + e.deltaY * 0.005));
      e.preventDefault();
    }, { passive: false });
  }

  function wasDragged()  { return _dragged; }
  function isMouseDown() { return _mouseDown; }

  function getEye() {
    const ax = angleX * Math.PI/180, ay = angleY * Math.PI/180;
    return [
      distance * Math.cos(ax) * Math.sin(ay),
      distance * Math.sin(ax),
      distance * Math.cos(ax) * Math.cos(ay),
    ];
  }

  function getViewMatrix() {
    const eye = getEye();
    const [ex, ey, ez] = eye;
    const fz = normalize3([-ex, -ey, -ez]);
    const fx = normalize3(cross3(fz, [0, 1, 0]));
    const fy = cross3(fx, fz);
    return new Float32Array([
      fx[0], fy[0], -fz[0], 0,
      fx[1], fy[1], -fz[1], 0,
      fx[2], fy[2], -fz[2], 0,
      -dot3(fx,eye), -dot3(fy,eye), dot3(fz,eye), 1,
    ]);
  }

  function getProjMatrix(aspect) {
    const fov = 45 * Math.PI/180, near = 0.01, far = 100;
    const f   = 1 / Math.tan(fov / 2);
    const nf  = 1 / (near - far);
    return new Float32Array([
      f/aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far+near)*nf, -1,
      0, 0, 2*far*near*nf, 0,
    ]);
  }

  function dot3(a,b)    { return a[0]*b[0]+a[1]*b[1]+a[2]*b[2]; }
  function cross3(a,b)  { return [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]]; }
  function normalize3(v){ const l = Math.hypot(...v); return v.map(x => x/l); }

  return { init, getEye, getViewMatrix, getProjMatrix, wasDragged, isMouseDown };
})();