// The smallest files of each kind the shop takes, as their first bytes
// identify them
export const images = {
  // A real 1x1 png
  png: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64'
  ),
  jpg: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, ...Buffer.from('JFIF')]),
  webp: Buffer.concat([
    Buffer.from('RIFF'),
    Buffer.from([0x1a, 0, 0, 0]),
    Buffer.from('WEBPVP8L'),
  ]),
};

// Larger than the 2 MB an image may be, and starts like a png
export const tooLarge = Buffer.concat([images.png, Buffer.alloc(2 * 1024 * 1024)]);
