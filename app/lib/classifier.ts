import { loadTensorflowModel, TensorflowModel } from "react-native-fast-tflite";
import * as ImageManipulator from "expo-image-manipulator";
import jpeg from "jpeg-js";
import { Buffer } from "buffer";

// EfficientNet-Lite0 float32 from MediaPipe:
//   input  : [1, 224, 224, 3] float32, (px/127.5) - 1
//   output : [1, 1001] float32 logits  (index 0 is "background")
// Model file is bundled in assets/ — see assets/download-model.sh.

const INPUT_SIZE = 224;
const OUTPUT_HAS_BG = true; // shift output indices by -1 to match standard ImageNet 1000

let modelPromise: Promise<TensorflowModel> | null = null;

function loadModelOnce(): Promise<TensorflowModel> {
  if (!modelPromise) {
    // [] = default CPU delegate. Could pass ["android-gpu"] or ["nnapi"] on
    // Android for hardware acceleration, but CPU is the safest default.
    modelPromise = loadTensorflowModel(
      require("../assets/efficientnet_lite0.tflite"),
      []
    ).catch((e) => {
      // CRITICAL: do NOT cache a rejected promise. In a dev build the 18 MB
      // model streams over WiFi from Metro; if that socket aborts (e.g. the
      // app backgrounds for the wallet mid-download), a cached rejection
      // would brick the classifier permanently. Reset so the next call
      // retries the download fresh.
      modelPromise = null;
      throw e;
    });
  }
  return modelPromise;
}

/**
 * Get the TFLite model, retrying transient load failures (dev-build network
 * hiccups). Once loaded, the model is cached in memory — subsequent calls are
 * instant and never re-download.
 */
async function getModel(attempts = 3): Promise<TensorflowModel> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await loadModelOnce();
    } catch (e) {
      lastErr = e;
      console.warn(
        `[classifier] model load failed (attempt ${i + 1}/${attempts}):`,
        (e as any)?.message ?? e
      );
      if (i < attempts - 1) {
        await new Promise((r) => setTimeout(r, 1_000));
      }
    }
  }
  throw lastErr;
}

export async function warmUpClassifier() {
  await getModel();
}

export type ClassResult = {
  classIndex: number;     // 0..999, standard ImageNet
  confidence: number;     // 0..1
};

export async function classifyPhoto(uri: string, topK = 5): Promise<ClassResult[]> {
  const resized = await ImageManipulator.manipulateAsync(
    uri,
    [{ resize: { width: INPUT_SIZE, height: INPUT_SIZE } }],
    { compress: 0.9, format: ImageManipulator.SaveFormat.JPEG, base64: true }
  );
  if (!resized.base64) throw new Error("resize failed: no base64");

  const jpegBytes = Buffer.from(resized.base64, "base64");
  const decoded = jpeg.decode(jpegBytes, { useTArray: true });
  const { data, width, height } = decoded;
  if (width !== INPUT_SIZE || height !== INPUT_SIZE) {
    throw new Error(`decoded size mismatch: ${width}x${height}`);
  }

  // RGBA → RGB, normalize to (px/127.5) - 1
  const input = new Float32Array(INPUT_SIZE * INPUT_SIZE * 3);
  for (let i = 0, j = 0; i < data.length; i += 4) {
    input[j++] = data[i]     / 127.5 - 1;
    input[j++] = data[i + 1] / 127.5 - 1;
    input[j++] = data[i + 2] / 127.5 - 1;
  }

  const model = await getModel();
  // fast-tflite v3 takes raw ArrayBuffer[] (not typed arrays) and returns the same.
  // `input.buffer` is the underlying ArrayBuffer — safe because we created the
  // Float32Array via `new Float32Array(size)` so the buffer is exactly the right
  // length and not a shared slice.
  const outputs = await model.run([input.buffer as ArrayBuffer]);
  const raw = new Float32Array(outputs[0]);

  // Softmax (optional; we only need ordering — argmax works) then top-K
  const offsetStart = OUTPUT_HAS_BG ? 1 : 0;
  const scored: ClassResult[] = [];
  for (let i = offsetStart; i < raw.length; i++) {
    scored.push({ classIndex: i - offsetStart, confidence: raw[i] });
  }
  scored.sort((a, b) => b.confidence - a.confidence);

  // Softmax just over the top results so the confidence reads as a probability.
  const top = scored.slice(0, topK);
  const maxLogit = top[0].confidence;
  const exps = top.map((r) => Math.exp(r.confidence - maxLogit));
  const sum = exps.reduce((a, b) => a + b, 0);
  return top.map((r, i) => ({ ...r, confidence: exps[i] / sum }));
}

export function matchesChallenge(results: ClassResult[], targetIndices: number[]): ClassResult | null {
  for (const r of results) {
    if (targetIndices.includes(r.classIndex)) return r;
  }
  return null;
}
