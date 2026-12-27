export interface PageBlock { key: string, top: number, bottom: number }
/** Une réponse plus longue qu'un tiers de page passe d'une page à l'autre entre deux lignes. Les autres restent entières. */
export const isLoose = ({ top, bottom }: PageBlock, height: number) => bottom - top > height / 3
/** Combien de pages, en rangeant les blocs comme le navigateur. `line` : hauteur d'une ligne, jamais coupée. */
export function countPages(blocks: PageBlock[], height: number, line: number): number {
  let pages = 1, start = blocks[0]?.top ?? 0
  for (const block of blocks) {
    if (!isLoose(block, height)) {
      if (block.bottom - start > height) {
        pages++
        start = block.top
      }
      continue
    }
    while (block.bottom - start > height) {
      const fits = Math.max(0, Math.floor((start + height - block.top) / line)) * line
      pages++
      start = block.top + fits
    }
  }
  return pages
}
