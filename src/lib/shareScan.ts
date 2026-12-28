/** 서버에서 받은 공유 사본을 화면용 스캔으로 바꾼다(빠진 필드는 upgrade 가 채운다). 사진은 주소로 읽는다. 모양이 다르면 null */
import type { Scan } from '../types';
import { shareImageUrl } from './share';
import { upgrade } from './upgrade';

export const fromShared = (raw: unknown, shareId: string): Scan | null => {
  if (typeof raw !== 'object' || raw === null) return null;
  const s = raw as Partial<Scan>;
  if (typeof s.id !== 'string' || !Array.isArray(s.items)) return null;
  return { ...upgrade(s as Scan), imageDataUrl: shareImageUrl(shareId, s.id) };
};
