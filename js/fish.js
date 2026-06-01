const Fish = (() => {
  let gl, prog;
  let meshes = [];
  let loaded = false;

  // Three fish: well-separated by radius, depth, speed and phase.
  // Radii chosen so fish never share the same ring.
  // Speeds are incommensurate (irrational ratios) so they never sync up.
  const paths = [
    { r:0.28, y:-0.38, speed: 0.42, phase:0.00, scale:0.020,
      fR:0.71, fY:0.93, fA:0.53, aR:0.06, aY:0.07 },
    { r:0.55, y:-0.08, speed:-0.31, phase:2.09, scale:0.022,  // clockwise
      fR:0.57, fY:0.79, fA:0.67, aR:0.07, aY:0.06 },
    { r:0.76, y: 0.14, speed: 0.58, phase:4.19, scale:0.019,
      fR:0.83, fY:1.07, fA:0.89, aR:0.05, aY:0.05 },
  ];

  async function load(glCtx, program, url) {
    gl = glCtx; prog = program;
    const buf      = await (await fetch(url)).arrayBuffer();
    const jsonLen  = new Uint32Array(buf, 12, 1)[0];
    const gltf     = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jsonLen)));
    const binStart = 20 + jsonLen + 8;
    const bin      = buf.slice(binStart);

    for (const mesh of gltf.meshes) {
      for (const prim of mesh.primitives) {
        const vao = gl.createVertexArray();
        gl.bindVertexArray(vao);
        uploadAttr(gltf, bin, prim.attributes.POSITION,    0, 3);
        if (prim.attributes.NORMAL     !== undefined)
          uploadAttr(gltf, bin, prim.attributes.NORMAL,     1, 3);
        if (prim.attributes.TEXCOORD_0 !== undefined)
          uploadAttr(gltf, bin, prim.attributes.TEXCOORD_0, 2, 2);

        const iAcc  = gltf.accessors[prim.indices];
        const iView = gltf.bufferViews[iAcc.bufferView];
        const IndexType = (iAcc.componentType === 5125) ? Uint32Array : Uint16Array;
        const iData = new IndexType(bin,
          (iView.byteOffset||0)+(iAcc.byteOffset||0), iAcc.count);
        const ebo = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, iData, gl.STATIC_DRAW);
        const indexType = (iAcc.componentType===5125) ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;

        let tex = null;
        const matIdx = prim.material;
        if (matIdx !== undefined) {
          const mat    = gltf.materials[matIdx];
          const texIdx = mat?.pbrMetallicRoughness?.baseColorTexture?.index;
          if (texIdx !== undefined) {
            const imgIdx  = gltf.textures[texIdx].source;
            const imgView = gltf.bufferViews[gltf.images[imgIdx].bufferView];
            tex = blobToTexture(
              new Uint8Array(bin, imgView.byteOffset||0, imgView.byteLength));
          }
        }
        gl.bindVertexArray(null);
        meshes.push({ vao, count: iAcc.count, tex, indexType });
      }
    }
    loaded = true;
  }

  function uploadAttr(gltf, bin, accIdx, loc, n) {
    const acc  = gltf.accessors[accIdx];
    const view = gltf.bufferViews[acc.bufferView];
    const data = new Float32Array(bin,
      (view.byteOffset||0)+(acc.byteOffset||0), acc.count*n);
    const vbo  = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 0, 0);
  }

  function blobToTexture(bytes) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA,
                  gl.UNSIGNED_BYTE, new Uint8Array([255,255,255,255]));
    const img = new Image();
    img.onload = () => {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.generateMipmap(gl.TEXTURE_2D);
    };
    img.src = URL.createObjectURL(new Blob([bytes]));
    return tex;
  }

  // Pure Ry rotation + uniform scale, column-major for WebGL
  // Fish faces +Z in model space, so Ry steers the nose direction.
  function makeModel(tx, ty, tz, ry, scale) {
    const c = Math.cos(ry), s = Math.sin(ry);
    return new Float32Array([
       c*scale, 0, -s*scale, 0,
       0,    scale,    0,    0,
       s*scale, 0,  c*scale, 0,
       tx,      ty,  tz,     1,
    ]);
  }

  function normalMat(ry) {
    const c = Math.cos(ry), s = Math.sin(ry);
    return new Float32Array([
       c, 0, -s,
       0, 1,  0,
       s, 0,  c,
    ]);
  }

  // Evaluate a fish path at time t, returning {x,y,z}
  function evalPath(p, t) {
    const angle = t * p.speed + p.phase;
    const r = p.r + Math.sin(t * p.fR) * p.aR;
    const a = angle + Math.sin(t * p.fA) * 0.28;
    const y = p.y  + Math.sin(t * p.fY) * p.aY;
    return { x: Math.cos(a)*r, y, z: Math.sin(a)*r };
  }

  function render(time, view, proj, lightDir, eyePos, waterTex, causticTex, shadowCasters, shadowTex, lightMat) {
    gl.useProgram(prog);
    gl.uniformMatrix4fv(gl.getUniformLocation(prog,'u_view'),   false, view);
    gl.uniformMatrix4fv(gl.getUniformLocation(prog,'u_proj'),   false, proj);
    gl.uniform3fv(gl.getUniformLocation(prog,'u_light'),  lightDir);
    gl.uniform3fv(gl.getUniformLocation(prog,'u_eyePos'), eyePos);
    gl.uniform1f(gl.getUniformLocation(prog,'u_time'),    time);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, waterTex);
    gl.uniform1i(gl.getUniformLocation(prog,'u_water'), 1);

    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, causticTex);
    gl.uniform1i(gl.getUniformLocation(prog,'u_causticTex'), 2);

    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, shadowTex);
    gl.uniform1i(gl.getUniformLocation(prog,'u_shadowMap'), 3);
    gl.uniformMatrix4fv(gl.getUniformLocation(prog,'u_lightMat'), false, lightMat);

    // ADD THIS BLOCK:
    if (shadowCasters) {
      const sc = shadowCasters;
      gl.uniform3f(gl.getUniformLocation(prog,'u_fishPos0'), sc.fishPos[0].x, sc.fishPos[0].y, sc.fishPos[0].z);
      gl.uniform3f(gl.getUniformLocation(prog,'u_fishPos1'), sc.fishPos[1].x, sc.fishPos[1].y, sc.fishPos[1].z);
      gl.uniform3f(gl.getUniformLocation(prog,'u_fishPos2'), sc.fishPos[2].x, sc.fishPos[2].y, sc.fishPos[2].z);
      gl.uniform1f(gl.getUniformLocation(prog,'u_fishScale'), sc.fishScale);
      gl.uniform3f(gl.getUniformLocation(prog,'u_rockPos'), sc.rockPos[0], sc.rockPos[1], sc.rockPos[2]);
      gl.uniform1f(gl.getUniformLocation(prog,'u_rockRadius'), sc.rockRadius);
    }



    for (const p of paths) {
      const pos  = evalPath(p, time);
      // Facing: point nose toward where the fish will be 16ms from now
      const pos2 = evalPath(p, time + 0.016);
      const dvx  = pos2.x - pos.x;
      const dvz  = pos2.z - pos.z;
      // atan2(vx, vz): angle such that Ry(facing)*(0,0,1) = velocity direction
      const facing = Math.atan2(dvx, dvz);

      const model = makeModel(pos.x, pos.y, pos.z, facing, p.scale);
      gl.uniformMatrix4fv(gl.getUniformLocation(prog,'u_model'),     false, model);
      gl.uniformMatrix3fv(gl.getUniformLocation(prog,'u_normalMat'), false, normalMat(facing));

      for (const m of meshes) {
        if (m.tex) {
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, m.tex);
          gl.uniform1i(gl.getUniformLocation(prog,'u_texture'), 0);
        }
        gl.bindVertexArray(m.vao);
        gl.drawElements(gl.TRIANGLES, m.count, m.indexType, 0);
      }
    }
    gl.bindVertexArray(null);
  }

  function renderShadow(shadowProg, lightMat, time) {
    if (!meshes.length) return;
    gl.useProgram(shadowProg);
    gl.uniformMatrix4fv(gl.getUniformLocation(shadowProg,'u_lightMat'), false, lightMat);
    gl.uniform1f(gl.getUniformLocation(shadowProg,'u_time'), time);
    for (const p of paths) {
      const pos    = evalPath(p, time);
      const pos2   = evalPath(p, time + 0.016);
      const facing = Math.atan2(pos2.x - pos.x, pos2.z - pos.z);
      const model  = makeModel(pos.x, pos.y, pos.z, facing, p.scale);
      gl.uniformMatrix4fv(gl.getUniformLocation(shadowProg,'u_model'), false, model);
      for (const m of meshes) {
        gl.bindVertexArray(m.vao);
        gl.drawElements(gl.TRIANGLES, m.count, m.indexType, 0);
      }
    }
    gl.bindVertexArray(null);
  }

  return { load, render, renderShadow, getPaths: () => paths, evalPathPublic: evalPath };
})();
