#!/usr/bin/env bash
# Download the EfficientNet-Lite0 float32 image classifier from MediaPipe.
# ~19 MB, 1001 ImageNet-1k classes (index 0 = background, our classifier skips it).
set -euo pipefail
cd "$(dirname "$0")/../assets"
URL="https://storage.googleapis.com/mediapipe-models/image_classifier/efficientnet_lite0/float32/latest/efficientnet_lite0.tflite"
if [[ -f efficientnet_lite0.tflite ]]; then
  echo "Model already present."
  exit 0
fi
echo "Downloading $URL ..."
curl -L --fail -o efficientnet_lite0.tflite "$URL"
echo "Done: $(ls -lh efficientnet_lite0.tflite | awk '{print $5}')"
