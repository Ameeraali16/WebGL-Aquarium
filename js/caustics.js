// js/caustics.js
const Caustics = (() => {
  const TEX_SIZE = 1024;
  let gl, prog, tex, fbo, grid;

  function init(glCtx, program) {
    gl   = glCtx;
    prog = program;

    // ── USE FLOAT TEXTURE so additive blending can exceed 1.0 ──────────────
    // Without this, brightness > 1.0 clamps immediately and caustic
    // patterns look flat / washed out.
    tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F,
                  TEX_SIZE, TEX_SIZE, 0, gl.RGBA, gl.FLOAT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    fbo  = createFBO(gl, tex);
    grid = createGridMesh(gl, 256);  // higher res = sharper caustic detail
  }

  function update(waterTexture, lightDir) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.viewport(0, 0, TEX_SIZE, TEX_SIZE);

    // Clear to zero (not black — actual float zero)
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.useProgram(prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, waterTexture);
    gl.uniform1i(gl.getUniformLocation(prog, 'u_water'), 0);
    gl.uniform3fv(gl.getUniformLocation(prog, 'u_light'), lightDir);

    // Additive blending: every triangle of refracted light adds brightness
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.disable(gl.DEPTH_TEST);

    gl.bindVertexArray(grid.vao);
    gl.drawElements(gl.TRIANGLES, grid.count, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(null);

    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  function getTexture() { return tex; }
  return { init, update, getTexture };
})();
