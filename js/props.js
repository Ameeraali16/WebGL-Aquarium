// js/props.js
const Props = (() => {
  let gl, prog;
  const objects = []; // { meshes, model, normalMat }

  // col-major 4x4: scale + Ry rotation + translation
  function makeModel(tx, ty, tz, ry, sx, sy, sz) {
    const c = Math.cos(ry), s = Math.sin(ry);
    return new Float32Array([
       c*sx,  0,    -s*sx,  0,
       0,     sy,    0,     0,
       s*sz,  0,     c*sz,  0,
       tx,    ty,    tz,    1,
    ]);
  }

  function makeNormalMat(ry) {
    const c = Math.cos(ry), s = Math.sin(ry);
    return new Float32Array([c, 0, s,  0, 1, 0,  -s, 0, c]);
  }

  async function loadGLB(url) {
    const buf     = await (await fetch(url)).arrayBuffer();
    const jsonLen = new Uint32Array(buf, 12, 1)[0];
    const gltf    = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jsonLen)));
    const binStart = 20 + jsonLen + 8;
    const bin      = buf.slice(binStart);
    const meshes   = [];

    for (const mesh of gltf.meshes) {
      for (const prim of mesh.primitives) {
        const vao = gl.createVertexArray();
        gl.bindVertexArray(vao);
        uploadAttr(gltf, bin, prim.attributes.POSITION, 0, 3);
        if (prim.attributes.NORMAL     != null) uploadAttr(gltf, bin, prim.attributes.NORMAL,     1, 3);
        if (prim.attributes.TEXCOORD_0 != null) uploadAttr(gltf, bin, prim.attributes.TEXCOORD_0, 2, 2);

        const iAcc  = gltf.accessors[prim.indices];
        const iView = gltf.bufferViews[iAcc.bufferView];
        const IType = iAcc.componentType === 5125 ? Uint32Array : Uint16Array;
        const iData = new IType(bin, (iView.byteOffset||0)+(iAcc.byteOffset||0), iAcc.count);
        const ebo   = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, iData, gl.STATIC_DRAW);
        const indexType = iAcc.componentType === 5125 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;

        let tex = null;
        const matIdx = prim.material;
        if (matIdx != null) {
          const mat    = gltf.materials[matIdx];
          const texIdx = mat?.pbrMetallicRoughness?.baseColorTexture?.index;
          if (texIdx != null) {
            const imgIdx  = gltf.textures[texIdx].source;
            const imgView = gltf.bufferViews[gltf.images[imgIdx].bufferView];
            tex = blobTex(new Uint8Array(bin, imgView.byteOffset||0, imgView.byteLength));
          }
        }
        gl.bindVertexArray(null);
        meshes.push({ vao, count: iAcc.count, indexType, tex });
      }
    }
    return meshes;
  }

  function uploadAttr(gltf, bin, accIdx, loc, n) {
    const acc  = gltf.accessors[accIdx];
    const view = gltf.bufferViews[acc.bufferView];
    const data = new Float32Array(bin, (view.byteOffset||0)+(acc.byteOffset||0), acc.count*n);
    const vbo  = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 0, 0);
  }

  function blobTex(bytes) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([180,140,100,255]));
    const img = new Image();
    img.onload = () => {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.generateMipmap(gl.TEXTURE_2D);
    };
    img.src = URL.createObjectURL(new Blob([bytes]));
    return tex;
  }

  async function load(glCtx, program) {
    gl = glCtx; prog = program;

    // Seaweed — back-left corner (x=-1, z=-1), small scale, slight random rotation
    const seaweedMeshes = await loadGLB('assets/sea_weed.glb');
    objects.push({
      meshes: seaweedMeshes,
      model:     makeModel(-0.50, -1.0, -0.50,  0.4,  0.25, 0.25, 0.25),
      normalMat: makeNormalMat(0.4),
    });


    // Gravel ground — centered on floor, large scale to cover the base
//     const gravelMeshes = await loadGLB('assets/gravel_ground.glb');
//    objects.push({
//       meshes: gravelMeshes,
//       model:     makeModel(0.0, -1.0, 0.0,  0.0,  0.019, 0.019, 0.019),
//       normalMat: makeNormalMat(0.0),
//     });

    // River rock — front-right corner, pulled slightly toward center
    const rockMeshes = await loadGLB('assets/river_rock.glb');
    objects.push({
      meshes: rockMeshes,
      model:     makeModel(0.5, -1.0, 0.5,  1.1,  0.0012, 0.0012, 0.0012),
      normalMat: makeNormalMat(1.1),
    });
  }

function render(view, proj, lightDir, eyePos, waterTex, causticTex, shadowCasters, shadowTex, lightMat) {
    if (!objects.length) return;
    gl.useProgram(prog);
    gl.uniformMatrix4fv(gl.getUniformLocation(prog,'u_view'),   false, view);
    gl.uniformMatrix4fv(gl.getUniformLocation(prog,'u_proj'),   false, proj);
    gl.uniform3fv(gl.getUniformLocation(prog,'u_light'),   lightDir);
    gl.uniform3fv(gl.getUniformLocation(prog,'u_eyePos'),  eyePos);
    gl.uniform1f(gl.getUniformLocation(prog,'u_time'),     0.0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, waterTex);
    gl.uniform1i(gl.getUniformLocation(prog,'u_water'), 1);

    // ADD THIS BLOCK:
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, causticTex);
    gl.uniform1i(gl.getUniformLocation(prog,'u_causticTex'), 2);

    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, shadowTex);
    gl.uniform1i(gl.getUniformLocation(prog,'u_shadowMap'), 3);
    gl.uniformMatrix4fv(gl.getUniformLocation(prog,'u_lightMat'), false, lightMat);

    if (shadowCasters) {
      const sc = shadowCasters;
      gl.uniform3f(gl.getUniformLocation(prog,'u_fishPos0'), sc.fishPos[0].x, sc.fishPos[0].y, sc.fishPos[0].z);
      gl.uniform3f(gl.getUniformLocation(prog,'u_fishPos1'), sc.fishPos[1].x, sc.fishPos[1].y, sc.fishPos[1].z);
      gl.uniform3f(gl.getUniformLocation(prog,'u_fishPos2'), sc.fishPos[2].x, sc.fishPos[2].y, sc.fishPos[2].z);
      gl.uniform1f(gl.getUniformLocation(prog,'u_fishScale'), sc.fishScale);
      gl.uniform3f(gl.getUniformLocation(prog,'u_rockPos'), sc.rockPos[0], sc.rockPos[1], sc.rockPos[2]);
      gl.uniform1f(gl.getUniformLocation(prog,'u_rockRadius'), sc.rockRadius);
    };

    for (const obj of objects) {
      gl.uniformMatrix4fv(gl.getUniformLocation(prog,'u_model'),     false, obj.model);
      gl.uniformMatrix3fv(gl.getUniformLocation(prog,'u_normalMat'), false, obj.normalMat);
      for (const m of obj.meshes) {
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

  function renderShadow(shadowProg, lightMat) {
    if (!objects.length) return;
    gl.useProgram(shadowProg);
    gl.uniformMatrix4fv(gl.getUniformLocation(shadowProg,'u_lightMat'), false, lightMat);
    gl.uniform1f(gl.getUniformLocation(shadowProg,'u_time'), 0.0);
    for (const obj of objects) {
      gl.uniformMatrix4fv(gl.getUniformLocation(shadowProg,'u_model'), false, obj.model);
      for (const m of obj.meshes) {
        gl.bindVertexArray(m.vao);
        gl.drawElements(gl.TRIANGLES, m.count, m.indexType, 0);
      }
    }
    gl.bindVertexArray(null);
  }

  return { load, render, renderShadow };
})();