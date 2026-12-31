import { getDownloadURL, getStorage, ref, uploadBytes } from 'firebase/storage';
import { app } from '../firebase';

function dataUrlToBlob(dataUrl: string): { blob: Blob; ext: string } {
  const match = dataUrl.match(/^data:(image\/(jpeg|jpg|png|webp));base64,(.+)$/i);
  if (!match) {
    throw new Error('Format de capture non supporté pour le stockage cloud.');
  }
  const mime = match[1].toLowerCase();
  const ext = match[2].toLowerCase() === 'jpeg' ? 'jpg' : match[2].toLowerCase();
  const binary = atob(match[3]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return { blob: new Blob([bytes], { type: mime }), ext };
}

/**
 * Uploads a community proof capture to Firebase Storage so Firestore documents stay compact
 * instead of embedding ~450 KB base64 payloads directly inside documents.
 * Returns { url, storageMode: 'storage' } on success, or falls back to null when Storage
 * is not enabled/configured yet so submissions never break.
 */
export async function tryUploadProofToStorage(params: {
  uid: string;
  sha256: string;
  dataUrl: string;
}): Promise<{ url: string; storagePath: string } | null> {
  try {
    const { blob, ext } = dataUrlToBlob(params.dataUrl);
    const storage = getStorage(app);
    const storagePath = `communityProofs/${params.uid}/${params.sha256}.${ext}`;
    const objectRef = ref(storage, storagePath);
    await uploadBytes(objectRef, blob, {
      contentType: blob.type,
      cacheControl: 'public, max-age=31536000, immutable',
    });
    const url = await getDownloadURL(objectRef);
    return { url, storagePath };
  } catch {
    return null;
  }
}
