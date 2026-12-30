// Shop and collection cards are ordinary DOM controls. Draw all their portraits
// together on the game's GPU, with a single readback only when the menu changes.
{
  const cards = [];
  let batch, atlas;
  window.paintIcon = (el, draw) => cards.push({ el, draw });

  async function present(el, pixels, stride, left, top) {
    const { width, height } = el;
    // Crop before creating the bitmap so pending transfers don't copy the atlas.
    const tile = new ImageData(width, height);
    for (let row = 0; row < height; row++) {
      const i = 4 * ((top + row) * stride + left);
      tile.data.set(pixels.subarray(i, i + 4 * width), 4 * row * width);
    }
    const image = await createImageBitmap(tile);
    if (el.isConnected) el.getContext('bitmaprenderer').transferFromImageBitmap(image);
    else image.close(); // another menu replaced this one during the transfer
  }

  window.flushIcons = g => {
    if (!cards.length) return;
    batch ??= new VectorBatch(g.renderer);
    const cols = Math.ceil(Math.sqrt(cards.length));
    const w = Math.max(...cards.map(c => c.el.width)), h = Math.max(...cards.map(c => c.el.height));
    const width = cols * w, height = Math.ceil(cards.length / cols) * h;
    if (!atlas) atlas = PIXI.RenderTexture.create({ width, height });
    else if (atlas.width !== width || atlas.height !== height) atlas.resize(width, height);

    try {
      batch.begin();
      cards.forEach(({ el, draw }, i) => {
        batch.save();
        batch.originX = (i % cols) * w;
        batch.originY = Math.floor(i / cols) * h;
        batch.setTransform(1, 0, 0, 1, 0, 0);
        batch.beginPath();
        batch.rect(0, 0, el.width, el.height);
        batch.clip();
        draw(batch);
        batch.restore();
      });
      batch.capture(atlas);
      const { pixels } = g.renderer.extract.pixels({ target: atlas });
      PIXI.unpremultiplyAlpha(pixels); // WebGL stores premultiplied colors, ImageData expects straight RGBA.
      cards.forEach(({ el }, i) => {
        present(el, pixels, width, (i % cols) * w, Math.floor(i / cols) * h).catch(console.error);
      });
    } finally {
      Art.use(g);
      cards.length = 0;
    }
  };
}
