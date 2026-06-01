import os
import sys
import subprocess

try:
    from PIL import Image, ImageDraw, ImageFont
except Exception:
    subprocess.check_call([sys.executable, '-m', 'pip', 'install', 'Pillow'])
    from PIL import Image, ImageDraw, ImageFont

base = 'public/tiles'
os.makedirs(base, exist_ok=True)
for z in range(0, 3):
    for x in range(2**z):
        for y in range(2**z):
            path = os.path.join(base, str(z), str(x))
            os.makedirs(path, exist_ok=True)
            img = Image.new('RGB', (256, 256), (220, 220, 220))
            draw = ImageDraw.Draw(img)
            text = f'z={z} x={x} y={y}'
            try:
                font = ImageFont.truetype('arial.ttf', 18)
            except Exception:
                font = ImageFont.load_default()
            w, h = draw.textbbox((0, 0), text, font=font)[2:]
            draw.rectangle([0, 0, 255, 255], outline=(180, 180, 180), width=4)
            draw.text(((256-w)/2, (256-h)/2), text, fill='black', font=font)
            draw.text((10, 230), 'Local tile', fill='black', font=font)
            img.save(os.path.join(path, f'{y}.png'))

print('Created local tiles for z=0..2 under public/tiles/')
