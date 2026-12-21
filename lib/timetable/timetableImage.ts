import type { TimetableClass } from './types';
import { getNativeTimetableColor } from './timetableHelpers';

const days = '월화수목금토일';
const palette = ['#f8ceca', '#cbe6db', '#d9d5f6', '#ffe6b7', '#cde4fa', '#f6d7e7'];
const minutes = (value: string) => {
    const [hour, minute] = value.split(':').map(Number);
    return hour * 60 + minute;
};
// Render from the data, independent of viewport, scroll position, theme and selected controls.
export async function timetableImage(entries: TimetableClass[], semester: string): Promise<File> {
    const icon = new Image();
    icon.src = '/apple-touch-icon.png';
    await icon.decode();
    const blocks = entries.filter(c => c.day >= 0 && c.day < 5 && minutes(c.endTime) > minutes(c.startTime));
    const extra = entries.filter(c => !blocks.includes(c));
    const start = Math.floor(Math.min(...blocks.map(c => minutes(c.startTime))) / 60);
    const end = Math.ceil(Math.max(...blocks.map(c => minutes(c.endTime))) / 60);
    const hours = blocks.length ? end - start : 0;
    const top = hours ? 218 : 136;
    const left = 114, col = 208, row = 158;
    const bottom = top + hours * row;
    const footer = bottom + (extra.length ? 32 + extra.length * 78 : 0);
    const scale = Math.min(1, 4096 / (footer + 110));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(1200 * scale);
    canvas.height = Math.round((footer + 110) * scale);
    const ctx = canvas.getContext('2d')!;
    ctx.scale(scale, scale);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 1201, footer + 111);
    ctx.textBaseline = 'middle';

    function text(value: string, x: number, y: number, size: number, weight: number, color: string,
        align: CanvasTextAlign = 'left', width = 1100) {
        ctx.fillStyle = color;
        ctx.textAlign = align;
        ctx.font = `${weight} ${size}px "Wanted Sans Variable", -apple-system, system-ui, sans-serif`;
        ctx.fillText(value, x, y, width);
    }
    function line(x: number, y: number, w: number, h: number) {
        ctx.fillStyle = '#e9e7ea';
        ctx.fillRect(x, y, w, h);
    }

    text(semester || '시간표', 48, 80, 52, 750, '#30282c');
    line(46, 136, 1108, 2);
    if (hours) {
        for (let d = 0; d < 5; d++) {
            text(days[d], left + (d + .5) * col, 177, 30, 650, '#595158', 'center');
            if (d) line(left + d * col, top, 2, hours * row);
        }
        for (let h = 0; h <= hours; h++) {
            const y = top + h * row;
            line(left, y, 5 * col, 2);
            if (h < hours) text(String(start + h), left - 24, y + 16, 24, 550, '#878187', 'right');
        }
    }

    const titles = [...new Set(blocks.map(c => c.title))];
    for (const c of blocks) {
        const x = left + c.day * col + 5;
        const y = top + (minutes(c.startTime) / 60 - start) * row + 5;
        const height = Math.max(1, (minutes(c.endTime) - minutes(c.startTime)) * row / 60 - 10);
        const color = getNativeTimetableColor(c.color)?.light;
        const ink = color?.text ?? '#322c34';
        ctx.save();
        ctx.fillStyle = color?.background ?? palette[titles.indexOf(c.title) % palette.length];
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, col - 10, height, 18);
        else ctx.rect(x, y, col - 10, height);
        ctx.fill();
        ctx.clip();
        const center = x + (col - 10) / 2;
        const chars = Array.from(c.title);
        const split = Math.ceil(chars.length / 2);
        const titleLines = chars.length > 6 && height >= 100
            ? [chars.slice(0, split).join('').trim(), chars.slice(split).join('').trim()] : [c.title];
        const details = height >= 110 ? c.info.split(/\s*\/\s*/).filter(Boolean) : [c.info].filter(Boolean);
        const count = titleLines.length + details.length;
        const step = Math.min(35, height / count);
        let baseline = y + (height - step * (count - 1)) / 2;
        for (const title of titleLines) {
            text(title, center, baseline, Math.min(29, step * .84), 700, ink, 'center', col - 30);
            baseline += step;
        }
        for (const detail of details) {
            text(detail, center, baseline, Math.min(24, step * .8), 500, ink, 'center', col - 30);
            baseline += step;
        }
        ctx.restore();
    }

    extra.forEach((c, index) => {
        const y = bottom + 32 + index * 78;
        line(46, y, 1108, 2);
        text(c.title, 48, y + 40, 28, 650, '#342d31');
    });

    // Convert the icon on white to a monochrome watermark, including on older WebKit.
    const mark = document.createElement('canvas');
    mark.width = mark.height = 40;
    const markCtx = mark.getContext('2d')!;
    markCtx.drawImage(icon, 36, 36, 108, 108, 0, 0, 40, 40);
    const pixels = markCtx.getImageData(0, 0, 40, 40);
    for (let i = 0; i < pixels.data.length; i += 4) {
        const gray = Math.round((pixels.data[i] + pixels.data[i + 1] + pixels.data[i + 2]) / 3);
        pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = gray;
    }
    markCtx.putImageData(pixels, 0, 0);
    ctx.globalAlpha = .52;
    ctx.drawImage(mark, 1014, footer + 31);
    text('KLAS+', 1152, footer + 53, 29, 750, '#555555', 'right');
    const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(data => data ? resolve(data) : reject(Error('PNG encoding failed')), 'image/png'));
    return new File([blob], 'KLAS+ 시간표.png', { type: 'image/png' });
}
