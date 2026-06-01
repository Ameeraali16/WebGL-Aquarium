const Water = (() => {
  const SIZE = 256;
  let gl, updateProg, normalProg, quadVAO;
  let texA, texB, texN, fboA, fboB, fboN;
  let current = 0;
  const dropQueue = [];
  let _energy = 0;

  function init(glCtx, programs) {
    gl = glCtx;
    updateProg = programs.update;
    normalProg = programs.normal;
    quadVAO = createQuadVAO(gl);

    texA = createFloatTexture(gl, SIZE, SIZE);
    texB = createFloatTexture(gl, SIZE, SIZE);
    texN = createFloatTexture(gl, SIZE, SIZE);
    fboA = createFBO(gl, texA);
    fboB = createFBO(gl, texB);
    fboN = createFBO(gl, texN);

    const zeros = new Float32Array(SIZE * SIZE * 4);
    gl.bindTexture(gl.TEXTURE_2D, texA);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, SIZE, SIZE, 0, gl.RGBA, gl.FLOAT, zeros);
    gl.bindTexture(gl.TEXTURE_2D, texB);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, SIZE, SIZE, 0, gl.RGBA, gl.FLOAT, zeros);
    gl.bindTexture(gl.TEXTURE_2D, texN);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, SIZE, SIZE, 0, gl.RGBA, gl.FLOAT, zeros);

    const drops = [
      [0.3, 0.3], [0.7, 0.4], [0.5, 0.7], [0.2, 0.6], [0.8, 0.2]
    ];
    for (const [nx, ny] of drops) {
      dropQueue.push({ nx, ny, radius: 0.05, strength: -0.012 });
      step();
    }
  }

  function addDrop(nx, ny, radius, strength) {
    dropQueue.push({ nx, ny, radius: radius * 1.4, strength: strength * 6.0 });
    _energy += Math.abs(strength * 6.0) * 3.0;
    _energy = Math.min(_energy, 12.0);
  }

  function getDamping() {
    return 0.986 + (_energy / 12.0) * 0.009;
  }

  function step() {
    _energy *= 0.992;

    const srcTex = current === 0 ? texA : texB;
    const dstFBO = current === 0 ? fboB : fboA;

    gl.bindFramebuffer(gl.FRAMEBUFFER, dstFBO);
    gl.viewport(0, 0, SIZE, SIZE);
    gl.useProgram(updateProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, srcTex);
    gl.uniform1i(gl.getUniformLocation(updateProg, 'u_tex'), 0);
    gl.uniform2f(gl.getUniformLocation(updateProg, 'u_texel'), 1/SIZE, 1/SIZE);
    gl.uniform1f(gl.getUniformLocation(updateProg, 'u_damping'), getDamping());

    const drop = dropQueue.shift();
    if (drop) {
      gl.uniform2f(gl.getUniformLocation(updateProg,'u_drop'), drop.nx, drop.ny);
      gl.uniform1f(gl.getUniformLocation(updateProg,'u_dropRadius'), drop.radius);
      gl.uniform1f(gl.getUniformLocation(updateProg,'u_dropStrength'), drop.strength);
    } else {
      gl.uniform2f(gl.getUniformLocation(updateProg,'u_drop'), -1.0, -1.0);
      gl.uniform1f(gl.getUniformLocation(updateProg,'u_dropRadius'), 0.03);
      gl.uniform1f(gl.getUniformLocation(updateProg,'u_dropStrength'), 0.0);
    }

    gl.bindVertexArray(quadVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    current = 1 - current;
  }

  function updateNormals() {
    const srcTex = current === 0 ? texA : texB;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fboN);
    gl.viewport(0, 0, SIZE, SIZE);
    gl.useProgram(normalProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, srcTex);
    gl.uniform1i(gl.getUniformLocation(normalProg, 'u_tex'), 0);
    gl.uniform2f(gl.getUniformLocation(normalProg, 'u_texel'), 1/SIZE, 1/SIZE);
    gl.bindVertexArray(quadVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  function getTexture() { return texN; }
  function getEnergy()  { return _energy; }

  return { init, step, updateNormals, addDrop, getTexture, getEnergy, SIZE };
})();