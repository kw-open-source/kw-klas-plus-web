import KlasNativeBridge from '../core/klasNativeBridge';

export async function shareTimetableImage(file: File) {
    // 브리지 메시지 용량 제한을 넘지 않도록 네이티브에서 한 번만 읽는다.
    const encoded = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1]);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
    });
    if (!encoded || encoded.length > 4194304) throw Error('Image exceeds sharing limit');
    let timer: number;
    const clear = () => {
        if (window.klasTakeTimetableImage === take) delete window.klasTakeTimetableImage;
        window.clearTimeout(timer);
    };
    const take = () => {
        clear();
        return encoded;
    };
    window.klasTakeTimetableImage = take;
    timer = window.setTimeout(clear, 10000);
    try {
        await KlasNativeBridge.shareTimetableImage();
    } catch (error) {
        clear();
        throw error;
    }
}
