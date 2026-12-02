export function optimizeImageUrl(
  url: string | undefined | null,
  width?: number,
  quality: 'auto:good' | 'auto:best' = 'auto:best'
): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (!trimmed) return '';

  // Serve modern WebP/AVIF format at maximum perceptual quality & Retina DPR without blurry downscaling
  if (trimmed.includes('res.cloudinary.com/') && trimmed.includes('/image/upload/')) {
    const marker = '/image/upload/';
    const idx = trimmed.indexOf(marker);
    const prefix = trimmed.slice(0, idx + marker.length);
    const rest = trimmed.slice(idx + marker.length);

    const firstSegment = rest.split('/')[0] || '';
    if (
      firstSegment.includes('f_auto') ||
      firstSegment.includes('q_auto') ||
      firstSegment.includes('w_')
    ) {
      return trimmed;
    }

    const transforms = [`f_auto`, `q_${quality}`, `dpr_auto`];
    if (width && width >= 1000) {
      transforms.push(`w_${width}`, 'c_limit');
    }

    return `${prefix}${transforms.join(',')}/${rest}`;
  }

  return trimmed;
}

export function optimizeVideoUrl(
  url: string | undefined | null,
  _isMobile = false
): string {
  if (!url) return '';
  // Preserve 100% original uploaded video resolution and bitrate
  return url.trim();
}
