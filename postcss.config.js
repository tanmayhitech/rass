import tailwindcss from 'tailwindcss';
import autoprefixer from 'autoprefixer';

const wrapTailwindBaseInLayer = () => ({
  postcssPlugin: 'wrap-tailwind-base-in-layer',
  Once(root, { AtRule }) {
    const startNodes = [];
    root.walkComments((comment) => {
      if (comment.text.trim() === '__ASTRYX_TW_BASE_START__') {
        startNodes.push(comment);
      }
    });

    for (const start of startNodes) {
      const parent = start.parent;
      if (!parent) continue;
      const toWrap = [];
      let end = null;
      let curr = start.next();
      while (curr) {
        if (curr.type === 'comment' && curr.text.trim() === '__ASTRYX_TW_BASE_END__') {
          end = curr;
          break;
        }
        toWrap.push(curr);
        curr = curr.next();
      }
      if (!end || toWrap.length === 0) continue;

      const layer = new AtRule({ name: 'layer', params: 'base' });
      for (const node of toWrap) {
        layer.append(node.clone());
        node.remove();
      }
      parent.insertAfter(start, layer);
      start.remove();
      end.remove();
    }
  },
});
wrapTailwindBaseInLayer.postcss = true;

export default {
  plugins: [tailwindcss(), wrapTailwindBaseInLayer(), autoprefixer()],
};
