#!/usr/bin/env python3
# ==================================================================
# thumb-has-transparency.py — does a PNG actually use its alpha?
#
# Many of the artwork PNGs carry an alpha channel that is fully
# opaque (every pixel alpha == max). Those gain nothing from PNG and
# are far smaller as JPEG, so make-thumbs.* uses this to decide the
# thumbnail format: real transparency -> keep PNG; opaque -> JPEG.
#
# Exit status (so a shell `if` reads naturally):
#   0  has real transparency, OR we couldn't be sure  -> keep PNG (safe)
#   1  confirmed fully opaque                          -> JPEG is fine
#
# Pure standard library (zlib + struct) — no Pillow, no ImageMagick,
# in keeping with the project's no-dependencies rule.
# ==================================================================
import sys, zlib, struct

def has_transparency(path):
    with open(path, 'rb') as fh:
        data = fh.read()
    if data[:8] != b'\x89PNG\r\n\x1a\n':
        return None                      # not a PNG — caller decides
    pos = 8
    width = height = bitdepth = colortype = None
    idat = bytearray()
    while pos + 8 <= len(data):
        ln = struct.unpack('>I', data[pos:pos+4])[0]
        ctype = data[pos+4:pos+8]
        chunk = data[pos+8:pos+8+ln]
        if ctype == b'IHDR':
            width, height, bitdepth, colortype = struct.unpack('>IIBB', chunk[:10])
        elif ctype == b'IDAT':
            idat += chunk
        elif ctype == b'IEND':
            break
        pos += 12 + ln
    if colortype is None:
        return None
    if colortype not in (4, 6):          # 4 = gray+alpha, 6 = RGBA; else no alpha
        return False
    if bitdepth not in (8, 16):
        return None                      # unusual depth — don't risk it
    channels = 4 if colortype == 6 else 2
    step = bitdepth // 8
    bpp = channels * step
    raw = zlib.decompress(bytes(idat))
    stride = width * bpp
    prev = bytearray(stride)
    abyte = (channels - 1) * step        # alpha byte offset within a pixel
    i = 0
    for _y in range(height):
        ft = raw[i]; i += 1
        line = bytearray(raw[i:i+stride]); i += stride
        if ft == 1:
            for x in range(bpp, stride):
                line[x] = (line[x] + line[x-bpp]) & 255
        elif ft == 2:
            for x in range(stride):
                line[x] = (line[x] + prev[x]) & 255
        elif ft == 3:
            for x in range(stride):
                a = line[x-bpp] if x >= bpp else 0
                line[x] = (line[x] + ((a + prev[x]) >> 1)) & 255
        elif ft == 4:
            for x in range(stride):
                a = line[x-bpp] if x >= bpp else 0
                b = prev[x]
                c = prev[x-bpp] if x >= bpp else 0
                p = a + b - c
                pa, pb, pc = abs(p-a), abs(p-b), abs(p-c)
                pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
                line[x] = (line[x] + pr) & 255
        for x in range(0, stride, bpp):
            if line[x + abyte] != 255:
                return True
        prev = line
    return False

def main():
    if len(sys.argv) != 2:
        return 0                          # misuse -> safe (keep PNG)
    try:
        r = has_transparency(sys.argv[1])
    except Exception:
        return 0                          # any trouble -> safe (keep PNG)
    return 1 if r is False else 0         # opaque -> 1; transparent/unknown -> 0

if __name__ == '__main__':
    sys.exit(main())
