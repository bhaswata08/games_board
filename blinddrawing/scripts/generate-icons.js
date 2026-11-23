const fs = require('fs');
const { execSync } = require('child_process');
const path = require('path');

const svgContent = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <filter id="shadow" x="-10%" y="-10%" width="130%" height="130%">
      <feDropShadow dx="0" dy="12" stdDeviation="8" flood-color="#000" flood-opacity="0.25"/>
    </filter>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FFF5C0"/>
      <stop offset="100%" stop-color="#FFE066"/>
    </linearGradient>
    <linearGradient id="crayonGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FF5252"/>
      <stop offset="100%" stop-color="#FF1744"/>
    </linearGradient>
  </defs>

  <!-- App Card Background -->
  <rect x="24" y="24" width="464" height="464" rx="100" fill="url(#bgGrad)" stroke="#222222" stroke-width="18" stroke-linejoin="round" />

  <!-- Doodled scribble trail -->
  <path d="M 80 340 C 120 440, 260 460, 360 400 C 440 340, 430 180, 320 120 C 220 70, 100 120, 130 220"
        fill="none" stroke="#FF7043" stroke-width="14" stroke-linecap="round" stroke-dasharray="14 18" opacity="0.75"/>

  <!-- Fun stars/sparkles -->
  <path d="M 90 90 Q 90 120, 60 120 Q 90 120, 90 150 Q 90 120, 120 120 Q 90 120, 90 90" fill="#FFB300" stroke="#222" stroke-width="4"/>
  <path d="M 430 80 Q 430 105, 405 105 Q 430 105, 430 130 Q 430 105, 455 105 Q 430 105, 430 80" fill="#00E676" stroke="#222" stroke-width="4"/>
  <path d="M 420 410 Q 420 430, 400 430 Q 420 430, 420 450 Q 420 430, 440 430 Q 420 430, 420 410" fill="#2979FF" stroke="#222" stroke-width="4"/>

  <!-- Big Red Crayon behind/around blindfold -->
  <g transform="rotate(42 256 256)" filter="url(#shadow)">
    <!-- Crayon Body -->
    <path d="M 170 120 L 342 120 L 342 380 L 170 380 Z" fill="url(#crayonGrad)" stroke="#222" stroke-width="14" stroke-linejoin="round"/>
    
    <!-- Crayon Wrapper (Teal) -->
    <path d="M 170 160 L 342 160 L 342 340 L 170 340 Z" fill="#00E5FF" stroke="#222" stroke-width="12"/>
    <!-- Wrapper decorative waves -->
    <path d="M 180 200 Q 210 185, 240 200 T 300 200 T 340 200" fill="none" stroke="#00838F" stroke-width="8" stroke-linecap="round"/>
    <path d="M 180 300 Q 210 285, 240 300 T 300 300 T 340 300" fill="none" stroke="#00838F" stroke-width="8" stroke-linecap="round"/>
    <!-- Oval badge on wrapper -->
    <ellipse cx="256" cy="250" rx="35" ry="25" fill="#FFF59D" stroke="#222" stroke-width="6"/>

    <!-- Crayon Tip (cone) -->
    <path d="M 170 120 L 256 30 L 342 120 Z" fill="#FF1744" stroke="#222" stroke-width="14" stroke-linejoin="round"/>
    <!-- Wax tip point highlight -->
    <path d="M 235 55 L 256 30 L 277 55 Z" fill="#FF8A80"/>
  </g>

  <!-- Big Bold Blindfold across the center -->
  <g filter="url(#shadow)">
    <!-- Blindfold Strap / Body -->
    <path d="M 35 240 C 130 215, 382 215, 477 240 L 485 330 C 382 360, 130 360, 27 330 Z"
          fill="#311B92" stroke="#222" stroke-width="16" stroke-linejoin="round"/>
    <!-- Blindfold Stitching -->
    <path d="M 45 250 C 135 230, 377 230, 467 250"
          fill="none" stroke="#7C4DFF" stroke-width="5" stroke-dasharray="10 8"/>
    <path d="M 40 320 C 135 345, 377 345, 472 320"
          fill="none" stroke="#7C4DFF" stroke-width="5" stroke-dasharray="10 8"/>

    <!-- Left Sleeping Eye (Cute Arc) -->
    <path d="M 125 285 Q 175 320, 225 285" fill="none" stroke="#FFEB3B" stroke-width="14" stroke-linecap="round"/>
    <!-- Eyelashes Left -->
    <line x1="145" y1="305" x2="135" y2="325" stroke="#FFEB3B" stroke-width="10" stroke-linecap="round"/>
    <line x1="175" y1="312" x2="175" y2="335" stroke="#FFEB3B" stroke-width="10" stroke-linecap="round"/>
    <line x1="205" y1="305" x2="215" y2="325" stroke="#FFEB3B" stroke-width="10" stroke-linecap="round"/>

    <!-- Right Sleeping Eye (Cute Arc) -->
    <path d="M 285 285 Q 335 320, 385 285" fill="none" stroke="#FFEB3B" stroke-width="14" stroke-linecap="round"/>
    <!-- Eyelashes Right -->
    <line x1="305" y1="305" x2="295" y2="325" stroke="#FFEB3B" stroke-width="10" stroke-linecap="round"/>
    <line x1="335" y1="312" x2="335" y2="335" stroke="#FFEB3B" stroke-width="10" stroke-linecap="round"/>
    <line x1="365" y1="305" x2="375" y2="325" stroke="#FFEB3B" stroke-width="10" stroke-linecap="round"/>
  </g>
</svg>
`;

const resDir = path.resolve(__dirname, '../res');
const svgPath = path.resolve(__dirname, '../res/ic_launcher.svg');
fs.writeFileSync(svgPath, svgContent);

const sizes = [
  { folder: 'mipmap-mdpi', size: 48 },
  { folder: 'mipmap-hdpi', size: 72 },
  { folder: 'mipmap-xhdpi', size: 96 },
  { folder: 'mipmap-xxhdpi', size: 144 },
  { folder: 'mipmap-xxxhdpi', size: 192 },
];

for (const { folder, size } of sizes) {
  const outDir = path.join(resDir, folder);
  if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, { recursive: true });
  }
  const outPng = path.join(outDir, 'ic_launcher.png');
  execSync(`magick -background none -density 300 "${svgPath}" -resize ${size}x${size} "${outPng}"`);
  console.log(`Generated ${outPng} (${size}x${size})`);
}
console.log('Icon generation complete!');
