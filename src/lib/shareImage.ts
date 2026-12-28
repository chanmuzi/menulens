/** 공유용 사진: 서버 저장 공간(30MB)을 아끼려고 한 장을 200KB 안으로 줄인다. 글자가 읽히는 선에서 화질 → 크기 순으로 낮춘다 */
export const SHARE_IMAGE_MAX_BYTES = 200 * 1024;
const STEPS: ReadonlyArray<readonly [side: number, quality: number]> = [[1280, 0.7], [1280, 0.55], [1024, 0.55], [900, 0.5], [720, 0.45]];

const load = (src: string): Promise<HTMLImageElement> => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error('image'));
  img.src = src;
});
const toBlob = (canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> => new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));

export const shrinkForShare = async (dataUrl: string): Promise<Blob> => {
  const img = await load(dataUrl);
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  let last: Blob | null = null;
  for (const [side, quality] of STEPS) {
    const scale = Math.min(1, side / Math.max(w, h));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
    last = await toBlob(canvas, quality);
    if (last && last.size <= SHARE_IMAGE_MAX_BYTES) return last;
  }
  if (!last) throw new Error('image');
  return last;
};
