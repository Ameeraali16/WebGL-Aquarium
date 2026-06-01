// renderer.js

// Tank walls go full height -1..+1 but we split them:
//  - floor (y=-1, isWall=0): always opaque, gravel + caustics
//  - walls (isWall=1): glass, transparent
// The water SURFACE mesh at y=0.5 is drawn separately.
// The "water fill" illusion comes from:
//   1. The wall glass tint being darker/bluer below WATER_Y in tank.frag
//   2. The water surface refraction ray-tracing the interior

// function buildTankMesh(gl) {
//   const quads = [
//     // floor y=-1, normal up
//     { verts:[[-1,-1,-1],[1,-1,-1],[1,-1,1],[-1,-1,1]], n:[0,1,0], wall:0 },
//     // back  z=-1
//     { verts:[[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1]], n:[0,0,1], wall:1 },
//     // front z=+1
//     { verts:[[1,-1,1],[-1,-1,1],[-1,1,1],[1,1,1]],    n:[0,0,-1], wall:1 },
//     // left  x=-1
//     { verts:[[-1,-1,1],[-1,-1,-1],[-1,1,-1],[-1,1,1]], n:[1,0,0], wall:1 },
//     // right x=+1
//     { verts:[[1,-1,-1],[1,-1,1],[1,1,1],[1,1,-1]],     n:[-1,0,0], wall:1 },
//   ];

//   const verts = [], indices = [];
//   let base = 0;
//   for (const q of quads) {
//     for (let k = 0; k < 4; k++) {
//       const [x,y,z] = q.verts[k];
//       verts.push(x,y,z, ...q.n, (x+1)*0.5,(y+1)*0.5, q.wall);
//     }
//     indices.push(base,base+1,base+2, base,base+2,base+3);
//     base += 4;
//   }

//   const vao = gl.createVertexArray();
//   gl.bindVertexArray(vao);
//   const stride = 9*4;
//   const vbo = gl.createBuffer();
//   gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
//   gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
//   gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0,3,gl.FLOAT,false,stride,0);
//   gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1,3,gl.FLOAT,false,stride,12);
//   gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2,2,gl.FLOAT,false,stride,24);
//   gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3,1,gl.FLOAT,false,stride,32);
//   const ebo = gl.createBuffer();
//   gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
//   gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
//   gl.bindVertexArray(null);
//   return { vao, count: indices.length };
// }

// function drawTank(gl, prog, mesh, view, proj, light, eye, tileTex, causticTex, waterTex) {
//   const I4 = new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]);
//   const I3 = new Float32Array([1,0,0, 0,1,0, 0,0,1]);

//   gl.useProgram(prog);
//   gl.uniformMatrix4fv(gl.getUniformLocation(prog,'u_model'),     false, I4);
//   gl.uniformMatrix4fv(gl.getUniformLocation(prog,'u_view'),      false, view);
//   gl.uniformMatrix4fv(gl.getUniformLocation(prog,'u_proj'),      false, proj);
//   gl.uniformMatrix3fv(gl.getUniformLocation(prog,'u_normalMat'), false, I3);
//   gl.uniform3fv(gl.getUniformLocation(prog,'u_light'),  light);
//   gl.uniform3fv(gl.getUniformLocation(prog,'u_eyePos'), new Float32Array(eye));
//   gl.uniform1f(gl.getUniformLocation(prog,'u_opacity'), 1.0);

//   gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tileTex);
//   gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, causticTex);
//   gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, waterTex);
//   gl.uniform1i(gl.getUniformLocation(prog,'u_tiles'),      0);
//   gl.uniform1i(gl.getUniformLocation(prog,'u_causticTex'), 1);
//   gl.uniform1i(gl.getUniformLocation(prog,'u_water'),      2);

//   gl.bindVertexArray(mesh.vao);

//   // Pass 1: opaque floor
//   gl.depthMask(true);
//   gl.disable(gl.BLEND);
//   gl.uniform1i(gl.getUniformLocation(prog,'u_isWall'), 0);
//   gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);

//   // Pass 2: glass walls (transparent, back-to-front doesn't matter much for additive glass)
//   gl.enable(gl.BLEND);
//   gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
//   gl.depthMask(false);
//   gl.uniform1i(gl.getUniformLocation(prog,'u_isWall'), 1);
//   gl.drawElements(gl.TRIANGLES, mesh.count - 6, gl.UNSIGNED_SHORT, 6*2);

//   gl.depthMask(true);
//   gl.disable(gl.BLEND);
//   gl.bindVertexArray(null);
// }


function buildTankMesh(gl) {
  const quads = [
    { verts:[[-1,-1,-1],[1,-1,-1],[1,-1,1],[-1,-1,1]],  n:[0,1,0],  wall:0 },
    { verts:[[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1]],  n:[0,0,1],  wall:1 },
    { verts:[[1,-1,1],[-1,-1,1],[-1,1,1],[1,1,1]],      n:[0,0,-1], wall:1 },
    { verts:[[-1,-1,1],[-1,-1,-1],[-1,1,-1],[-1,1,1]],  n:[1,0,0],  wall:1 },
    { verts:[[1,-1,-1],[1,-1,1],[1,1,1],[1,1,-1]],       n:[-1,0,0], wall:1 },
  ];
  const verts = [], indices = [];
  let base = 0;
  for (const q of quads) {
    for (let k = 0; k < 4; k++) {
      const [x,y,z] = q.verts[k];
      verts.push(x,y,z, ...q.n, (x+1)*0.5,(y+1)*0.5, q.wall);
    }
    indices.push(base,base+1,base+2, base,base+2,base+3);
    base += 4;
  }
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const stride = 9*4;
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0,3,gl.FLOAT,false,stride,0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1,3,gl.FLOAT,false,stride,12);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2,2,gl.FLOAT,false,stride,24);
  gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3,1,gl.FLOAT,false,stride,32);
  const ebo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return { vao, count: indices.length };
}

function drawTank(gl, prog, mesh, view, proj, light, eye, tileTex, causticTex, waterTex) {
  const I4 = new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]);
  const I3 = new Float32Array([1,0,0, 0,1,0, 0,0,1]);
  gl.useProgram(prog);
  gl.uniformMatrix4fv(gl.getUniformLocation(prog,'u_model'),     false, I4);
  gl.uniformMatrix4fv(gl.getUniformLocation(prog,'u_view'),      false, view);
  gl.uniformMatrix4fv(gl.getUniformLocation(prog,'u_proj'),      false, proj);
  gl.uniformMatrix3fv(gl.getUniformLocation(prog,'u_normalMat'), false, I3);
  gl.uniform3fv(gl.getUniformLocation(prog,'u_light'),  light);
  gl.uniform3fv(gl.getUniformLocation(prog,'u_eyePos'), new Float32Array(eye));
  gl.uniform1f(gl.getUniformLocation(prog,'u_opacity'), 1.0);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tileTex);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, causticTex);
  gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, waterTex);
  gl.uniform1i(gl.getUniformLocation(prog,'u_tiles'),      0);
  gl.uniform1i(gl.getUniformLocation(prog,'u_causticTex'), 1);
  gl.uniform1i(gl.getUniformLocation(prog,'u_water'),      2);
  gl.bindVertexArray(mesh.vao);

  // Pass 1: opaque floor — hide when camera is below tank floor (y < -1)
  gl.depthMask(true);
  gl.disable(gl.BLEND);
  gl.uniform1i(gl.getUniformLocation(prog,'u_isWall'), 0);
  if (eye[1] > -1.0) {
    gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
  }

  // Pass 2: glass walls — skip any wall the camera is "outside" of
  // Panels in mesh order after the floor (6 indices each, 2 bytes/index):
  //   [0] back  z=-1  normal [0, 0,+1]  visible when eye.z < -1  → eye[2] < -1
  //   [1] front z=+1  normal [0, 0,-1]  visible when eye.z >  1  → eye[2] >  1
  //   [2] left  x=-1  normal [+1,0, 0]  visible when eye.x < -1  → eye[0] < -1
  //   [3] right x=+1  normal [-1,0, 0]  visible when eye.x >  1  → eye[0] >  1
  //
  // A wall is visible (should be HIDDEN) when the eye is on the outside —
  // i.e. the dot(normal, eye - wallPos) < 0  ⟹  normal points away from eye.
  // Tank spans -1..+1, so a wall at coordinate ±1 with inward normal:
  //   hide back  (z=-1, normal +z) when eye.z > -1  (camera in front of it)
  //   hide front (z=+1, normal -z) when eye.z <  1  (camera behind it)
  //   hide left  (x=-1, normal +x) when eye.x > -1
  //   hide right (x=+1, normal -x) when eye.x <  1
  //
  // Evan Wallace rule: draw a wall only if the camera is OUTSIDE that wall's plane.

  const horizontalDist = Math.sqrt(eye[0]*eye[0] + eye[2]*eye[2]);
  const lookingVertically = horizontalDist < 0.3;
  const wallVisible = [
    lookingVertically || eye[2] > 0,   // back  wall
    lookingVertically || eye[2] < 0,   // front wall
    lookingVertically || eye[0] > 0,   // left  wall
    lookingVertically || eye[0] < 0,   // right wall
  ];
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.depthMask(false);
  gl.uniform1i(gl.getUniformLocation(prog,'u_isWall'), 1);

  for (let i = 0; i < 4; i++) {
    if (!wallVisible[i]) continue;
    // Each wall quad = 6 indices × 2 bytes; walls start after floor (offset 12 bytes)
    const byteOffset = 12 + i * 12;
    gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, byteOffset);
  }

  gl.depthMask(true);
  gl.disable(gl.BLEND);
  gl.bindVertexArray(null);
}

function drawWater(gl, prog, grid, view, proj, eye, light, waterTex, cubemap, tileTex, causticTex) {
  gl.useProgram(prog);
  gl.uniformMatrix4fv(gl.getUniformLocation(prog,'u_view'), false, view);
  gl.uniformMatrix4fv(gl.getUniformLocation(prog,'u_proj'), false, proj);
  gl.uniform3fv(gl.getUniformLocation(prog,'u_eyePos'), new Float32Array(eye));
  gl.uniform3fv(gl.getUniformLocation(prog,'u_light'),  light);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D,      waterTex);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_CUBE_MAP, cubemap);
  gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D,      tileTex);
  gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D,      causticTex);
  gl.uniform1i(gl.getUniformLocation(prog,'u_water'),      0);
  gl.uniform1i(gl.getUniformLocation(prog,'u_cubemap'),    1);
  gl.uniform1i(gl.getUniformLocation(prog,'u_tiles'),      2);
  gl.uniform1i(gl.getUniformLocation(prog,'u_causticTex'), 3);
  gl.bindVertexArray(grid.vao);
  gl.drawElements(gl.TRIANGLES, grid.count, gl.UNSIGNED_INT, 0);
  gl.bindVertexArray(null);
}
