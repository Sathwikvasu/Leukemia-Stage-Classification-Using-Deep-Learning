
import keras
import tensorflow as tf

model_paths = [
    "saved_models/effnet_best.keras",
    "saved_models/mobilenet_best.keras",
    "saved_models/xception_bigru_best.keras",
]

print("TensorFlow:", tf.__version__)
print("Keras:", keras.__version__)

for path in model_paths:
    print(f"\nLoading: {path}")

    try:
        model = keras.models.load_model(path, compile=False)
        print("SUCCESS: Model loaded")
        print("Input shape:", model.input_shape)
        print("Output shape:", model.output_shape)

    except Exception as error:
        print("FAILED:", type(error).__name__)
        print(error)
