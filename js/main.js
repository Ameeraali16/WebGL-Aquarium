// js/main.js

async function main() {
  
  const canvas = document.getElementById('c');
  canvas.width  = window.innerWidth;
  canvas.height = window.innerHeight;

  const gl = canvas.getContext('webgl2');
  if (!gl) { alert('WebGL 2 required'); return; }

  gl.getExtension('EXT_color_buffer_float');
  gl.getExtension('OES_texture_float_linear');

  const names = [
    'water_update.vert', 'water_update.frag',
    'water_normal.frag',
    'water_surface.vert', 'water_surface.frag',
    'caustics.vert', 'caustics.frag',
    'tank.vert', 'tank.frag',
    'fish.vert', 'fish.frag',
    'water_update.vert', 'post.frag',
    'shadow.vert', 'shadow.frag',
  ];
  const srcs = await Promise.all(names.map(n => loadText(`shaders/${n}`)));
  const [wuV,wuF,wnF, wsV,wsF, caV,caF, tkV,tkF, fiV,fiF, ptV,ptF, shV,shF] = srcs;

  const programs = {
    waterUpdate:  createProgram(gl, wuV, wuF),
    waterNormal:  createProgram(gl, wuV, wnF),
    waterSurface: createProgram(gl, wsV, wsF),
    caustics:     createProgram(gl, caV, caF),
    tank:         createProgram(gl, tkV, tkF),
    fish:         createProgram(gl, fiV, fiF),
    post:         createProgram(gl, ptV, ptF),
    shadow:       createProgram(gl, shV, shF),
  };
  for (const [name, prog] of Object.entries(programs))
    if (!prog) console.error(`Program failed: ${name}`);

  const cubemap = loadCubemap(gl, [
    'assets/cubemap/xpos.jpg','assets/cubemap/xneg.jpg',
    'assets/cubemap/ypos.jpg','assets/cubemap/yneg.jpg',
    'assets/cubemap/zpos.jpg','assets/cubemap/zneg.jpg',
  ]);
  const tileTex = loadTexture(gl, 'assets/gravel.jpg?v=2');

  Camera.init(canvas);
  Water.init(gl, { update: programs.waterUpdate, normal: programs.waterNormal });
  setTimeout(() => Water.addDrop(0.5, 0.5, 0.12, -0.08), 1000);
  Caustics.init(gl, programs.caustics);
  await Fish.load(gl, programs.fish, 'assets/fish/fish.glb');
  await Props.load(gl, programs.fish);

  const tankMesh  = buildTankMesh(gl);
  const waterGrid = createGridMesh(gl, 200);

  // ── Scene FBO ──────────────────────────────────────────────────────────
  const sceneTex = createColorTexture(gl, canvas.width, canvas.height);
  const depthRB  = gl.createRenderbuffer();
  gl.bindRenderbuffer(gl.RENDERBUFFER, depthRB);
  gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, canvas.width, canvas.height);
  const sceneFBO = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFBO);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sceneTex, 0);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthRB);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  // ── Shadow Map FBO ─────────────────────────────────────────────────────
  const SHADOW_SIZE = 1024;
  const shadowDepthTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, shadowDepthTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT32F, SHADOW_SIZE, SHADOW_SIZE, 0, gl.DEPTH_COMPONENT, gl.FLOAT, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const shadowFBO = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFBO);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowDepthTex, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  const quadVAO = createQuadVAO(gl);

  // Light from upper-left-front (normalized)
  const lv = [-2.0, 4.0, -1.5];
  const ll = Math.hypot(...lv);
  const lightDir = new Float32Array(lv.map(v => v/ll));

  // ── Light-space matrix (orthographic from light POV) ───────────────────
  // Light position — kept from original
  const lightPos = [-2.2, 4.4, -1.65];

  // Target the centre of the tank floor so the frustum covers fish + rock.
  // Rock is at [0.5, -0.92, 0.5]; fish swim around [0,0,0]–[1,0,1] range.
  // Aim for a point that encompasses both.
  const lightTarget = [0.3, -0.85, 0.3];

  function buildLightMatrix() {
    const fz = normalize3([
      lightTarget[0] - lightPos[0],
      lightTarget[1] - lightPos[1],
      lightTarget[2] - lightPos[2],
    ]);
    // Guard: if light points nearly straight down, use Z as up instead
    const up = Math.abs(fz[1]) > 0.99 ? [0, 0, 1] : [0, 1, 0];
    const fx = normalize3(cross3(fz, up));
    const fy = cross3(fx, fz);

    // Column-major view matrix (WebGL convention)
    const view = new Float32Array([
       fx[0],  fy[0],  -fz[0], 0,
       fx[1],  fy[1],  -fz[1], 0,
       fx[2],  fy[2],  -fz[2], 0,
      -dot3(fx, lightPos), -dot3(fy, lightPos), dot3(fz, lightPos), 1,
    ]);

    // Orthographic projection — frustum sized to contain the whole tank interior.
    // hw/hh of 1.6 gives a tighter fit than 1.8, reducing texel waste and
    // improving shadow resolution over the rock/fish area.
    const hw = 1.6, hh = 1.6, near = 0.5, far = 16.0;
    const proj = new Float32Array([
      1/hw,    0,              0, 0,
         0, 1/hh,              0, 0,
         0,    0, -2/(far-near), 0,
         0,    0, -(far+near)/(far-near), 1,
    ]);

    return mat4Mul(proj, view);
  }

  // Precompute refracted light direction for floor rectangle orientation.
  const IOR = 1.0 / 1.333;
  function refractVec(l) {
    const nx = -l[0], ny = -l[1], nz = -l[2];
    const cosi = ny;
    const k = 1 - IOR*IOR*(1 - cosi*cosi);
    if (k < 0) return [nx, ny, nz];
    const s = Math.sqrt(k);
    return [IOR*nx, IOR*ny + (IOR*cosi - s), IOR*nz];
  }
  function norm3(v) { const l = Math.hypot(...v); return v.map(x => x/l); }
  const refL   = refractVec([lightDir[0], lightDir[1], lightDir[2]]);
  const lRight = norm3(cross3(refL, [0, 1, 0]));
  const lUp    = norm3(cross3(lRight, refL));

  // ── Ripples ────────────────────────────────────────────────────────────
  function screenToWaterUV(clientX, clientY) {
    const rect  = canvas.getBoundingClientRect();
    const ndcX  = (clientX - rect.left) / rect.width  *  2.0 - 1.0;
    const ndcY  = (clientY - rect.top)  / rect.height * -2.0 + 1.0;
    const eye   = Camera.getEye();
    const invProj = mat4Invert(Camera.getProjMatrix(canvas.width / canvas.height));
    const invView = mat4Invert(Camera.getViewMatrix());
    let rv = mat4MulVec4(invProj, [ndcX, ndcY, -1.0, 1.0]);
    rv = [rv[0]/rv[3], rv[1]/rv[3], rv[2]/rv[3]];
    const rd4 = mat4MulVec4(invView, [rv[0], rv[1], rv[2], 0.0]);
    const rd  = normalize3([rd4[0], rd4[1], rd4[2]]);
    const WATER_Y = 0.5;
    if (Math.abs(rd[1]) < 0.0001) return null;
    const t = (WATER_Y - eye[1]) / rd[1];
    if (t < 0) return null;
    const hx = eye[0] + rd[0] * t;
    const hz = eye[2] + rd[2] * t;
    const nx = (hx + 1.0) * 0.5;
    const ny = (hz + 1.0) * 0.5;
    if (nx < 0 || nx > 1 || ny < 0 || ny > 1) return null;
    return [nx, ny];
  }

  canvas.addEventListener('mouseup', e => {
    if (Camera.wasDragged()) return;
    const uv = screenToWaterUV(e.clientX, e.clientY);
    if (uv) Water.addDrop(uv[0], uv[1], 0.06, -0.055);
  });

  window.addEventListener('resize', () => {
    canvas.width  = window.innerWidth;
    canvas.height = window.innerHeight;
    gl.bindRenderbuffer(gl.RENDERBUFFER, depthRB);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, canvas.width, canvas.height);
    gl.bindTexture(gl.TEXTURE_2D, sceneTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, canvas.width, canvas.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  });

  function frame(ts) {
    
    const time = ts / 1000;

    const fishPaths = Fish.getPaths();
    const fishPositions = fishPaths.map(p => Fish.evalPathPublic(p, time));

    Water.step();
    Water.updateNormals();
    Caustics.update(Water.getTexture(), lightDir);

    const eye  = Camera.getEye();
    const view = Camera.getViewMatrix();
    const proj = Camera.getProjMatrix(canvas.width / canvas.height);

    // ── Pass 0: Shadow map ─────────────────────────────────────────────
    const lightMat = buildLightMatrix();
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFBO);
    gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.colorMask(false, false, false, false);
    // Use back-face culling during shadow pass to reduce self-shadowing on
    // the rock (a convex mesh — its back faces define the occluder silhouette
    // correctly without needing front faces in the depth map).
    gl.cullFace(gl.BACK); gl.enable(gl.CULL_FACE);
    Fish.renderShadow(programs.shadow, lightMat, time);
    Props.renderShadow(programs.shadow, lightMat);
    gl.disable(gl.CULL_FACE);
    gl.colorMask(true, true, true, true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // ── Pass 1: Scene ──────────────────────────────────────────────────
    gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFBO);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0.01, 0.04, 0.08, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);

    // Bind shadow map to TEXTURE3 for all passes
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, shadowDepthTex);

    // 1. Opaque floor
    const tkProg = programs.tank;
    gl.useProgram(tkProg);

    gl.uniform3f(gl.getUniformLocation(tkProg, 'u_fishPos0'), fishPositions[0].x, fishPositions[0].y, fishPositions[0].z);
    gl.uniform3f(gl.getUniformLocation(tkProg, 'u_fishPos1'), fishPositions[1].x, fishPositions[1].y, fishPositions[1].z);
    gl.uniform3f(gl.getUniformLocation(tkProg, 'u_fishPos2'), fishPositions[2].x, fishPositions[2].y, fishPositions[2].z);
    gl.uniform1f(gl.getUniformLocation(tkProg, 'u_fishScale'), 0.021);
    gl.uniform3f(gl.getUniformLocation(tkProg, 'u_rockPos'),    0.5, -0.92, 0.5);
    gl.uniform1f(gl.getUniformLocation(tkProg, 'u_rockRadius'), 0.12);
    gl.uniform3f(gl.getUniformLocation(tkProg, 'u_lightCenter'), 0.52, -1.0, 0.39);
    gl.uniform3fv(gl.getUniformLocation(tkProg, 'u_lightRight'), new Float32Array(lRight));
    gl.uniform3fv(gl.getUniformLocation(tkProg, 'u_lightUp'),    new Float32Array(lUp));
    gl.uniform1f(gl.getUniformLocation(tkProg, 'u_lightWidth'),  0.85);
    gl.uniform1f(gl.getUniformLocation(tkProg, 'u_lightHeight'), 0.85);
    gl.uniform1i(gl.getUniformLocation(tkProg, 'u_shadowMap'), 3);
    gl.uniformMatrix4fv(gl.getUniformLocation(tkProg, 'u_lightMat'), false, lightMat);

    gl.depthMask(true);
    gl.disable(gl.BLEND);
    drawTank(gl, programs.tank, tankMesh, view, proj,
             lightDir, eye, tileTex, Caustics.getTexture(), Water.getTexture());

    // 2. Fish + Props
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    const shadowCasters = {
      fishPos:    fishPositions,
      fishScale:  0.021,
      rockPos:    [0.5, -0.92, 0.5],
      rockRadius: 0.12,
    };
    Fish.render(time, view, proj, lightDir, new Float32Array(eye),
                Water.getTexture(), Caustics.getTexture(), shadowCasters,
                shadowDepthTex, lightMat);
    Props.render(view, proj, lightDir, new Float32Array(eye),
                 Water.getTexture(), Caustics.getTexture(), shadowCasters,
                 shadowDepthTex, lightMat);

    // 3. Water surface
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    drawWater(gl, programs.waterSurface, waterGrid, view, proj,
              eye, lightDir, Water.getTexture(), cubemap,
              tileTex, Caustics.getTexture());
    gl.depthMask(true);
    gl.disable(gl.BLEND);

    // ── Post-process ───────────────────────────────────────────────────
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(programs.post);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sceneTex);
    gl.uniform1i(gl.getUniformLocation(programs.post, 'u_scene'), 0);
    gl.uniform2f(gl.getUniformLocation(programs.post, 'u_texel'), 1/canvas.width, 1/canvas.height);
    gl.bindVertexArray(quadVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindVertexArray(null);

    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
main();

// ── Math helpers ───────────────────────────────────────────────────────────
function cross3(a, b) {
  return [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
}
function dot3(a, b) { return a[0]*b[0]+a[1]*b[1]+a[2]*b[2]; }
function normalize3(v) {
  const l = Math.hypot(v[0], v[1], v[2]);
  return [v[0]/l, v[1]/l, v[2]/l];
}
function mat4Mul(a, b) {
  const out = new Float32Array(16);
  for (let i=0;i<4;i++) for (let j=0;j<4;j++)
    for (let k=0;k<4;k++) out[j*4+i] += a[k*4+i]*b[j*4+k];
  return out;
}
function mat4MulVec4(m, v) {
  return [
    m[0]*v[0]+m[4]*v[1]+m[8]*v[2] +m[12]*v[3],
    m[1]*v[0]+m[5]*v[1]+m[9]*v[2] +m[13]*v[3],
    m[2]*v[0]+m[6]*v[1]+m[10]*v[2]+m[14]*v[3],
    m[3]*v[0]+m[7]*v[1]+m[11]*v[2]+m[15]*v[3],
  ];
}
function mat4Invert(src) {
  const m = src;
  const dst = new Float32Array(16);
  const b00=m[0]*m[5]-m[1]*m[4], b01=m[0]*m[6]-m[2]*m[4];
  const b02=m[0]*m[7]-m[3]*m[4], b03=m[1]*m[6]-m[2]*m[5];
  const b04=m[1]*m[7]-m[3]*m[5], b05=m[2]*m[7]-m[3]*m[6];
  const b06=m[8]*m[13]-m[9]*m[12], b07=m[8]*m[14]-m[10]*m[12];
  const b08=m[8]*m[15]-m[11]*m[12], b09=m[9]*m[14]-m[10]*m[13];
  const b10=m[9]*m[15]-m[11]*m[13], b11=m[10]*m[15]-m[11]*m[14];
  const det=b00*b11-b01*b10+b02*b09+b03*b08-b04*b07+b05*b06;
  if (!det) return src;
  const d=1/det;
  dst[0] =( m[5]*b11-m[6]*b10+m[7]*b09)*d; dst[1] =(-m[1]*b11+m[2]*b10-m[3]*b09)*d;
  dst[2] =( m[13]*b05-m[14]*b04+m[15]*b03)*d; dst[3]=(-m[9]*b05+m[10]*b04-m[11]*b03)*d;
  dst[4] =(-m[4]*b11+m[6]*b08-m[7]*b07)*d; dst[5] =( m[0]*b11-m[2]*b08+m[3]*b07)*d;
  dst[6] =(-m[12]*b05+m[14]*b02-m[15]*b01)*d; dst[7]=( m[8]*b05-m[10]*b02+m[11]*b01)*d;
  dst[8] =( m[4]*b10-m[5]*b08+m[7]*b06)*d; dst[9] =(-m[0]*b10+m[1]*b08-m[3]*b06)*d;
  dst[10]=( m[12]*b04-m[13]*b02+m[15]*b00)*d; dst[11]=(-m[8]*b04+m[9]*b02-m[11]*b00)*d;
  dst[12]=(-m[4]*b09+m[5]*b07-m[6]*b06)*d; dst[13]=( m[0]*b09-m[1]*b07+m[2]*b06)*d;
  dst[14]=(-m[12]*b03+m[13]*b01-m[14]*b00)*d; dst[15]=( m[8]*b03-m[9]*b01+m[10]*b00)*d;
  return dst;
}

function loadCubemap(gl, urls) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
  const targets = [
    gl.TEXTURE_CUBE_MAP_POSITIVE_X, gl.TEXTURE_CUBE_MAP_NEGATIVE_X,
    gl.TEXTURE_CUBE_MAP_POSITIVE_Y, gl.TEXTURE_CUBE_MAP_NEGATIVE_Y,
    gl.TEXTURE_CUBE_MAP_POSITIVE_Z, gl.TEXTURE_CUBE_MAP_NEGATIVE_Z,
  ];
  for (let i = 0; i < 6; i++)
    gl.texImage2D(targets[i], 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([80,140,210,255]));
  let loaded = 0;
  for (let i = 0; i < 6; i++) {
    const img = new Image();
    img.onload = () => {
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
      gl.texImage2D(targets[i], 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      if (++loaded === 6) {
        gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
        gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      }
    };
    img.src = urls[i];
  }
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
  return tex;
}

function createColorTexture(gl, w, h) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  return tex;
}