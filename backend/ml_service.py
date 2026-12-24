import os
import base64

import cv2
import numpy as np
import tensorflow as tf


# --------------------------------------------------
# Paths and configuration
# --------------------------------------------------

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
MODELS_DIR = os.path.join(BASE_DIR, "saved_models")

CLASS_NAMES = ["Benign", "Early", "Pre", "Pro"]
NUM_CLASSES = 4

IMG_SIZE_224 = 224
IMG_SIZE_299 = 299

CONFIDENCE_THRESHOLD = 0.85
UNCERTAINTY_THRESHOLD = 0.10

print("Loading models...")

effnet_model = tf.keras.models.load_model(
    os.path.join(MODELS_DIR, "effnet_best.keras"),
    compile=False,
)

mobilenet_model = tf.keras.models.load_model(
    os.path.join(MODELS_DIR, "mobilenet_best.keras"),
    compile=False,
)

xception_bigru = tf.keras.models.load_model(
    os.path.join(MODELS_DIR, "xception_bigru_best.keras"),
    compile=False,
)

print("All 3 models loaded!")


# --------------------------------------------------
# Find the final convolution layer for Grad-CAM
# --------------------------------------------------

def get_last_conv_layer(model):
    for layer in reversed(model.layers):
        if isinstance(layer, tf.keras.layers.Conv2D):
            return layer.name

    raise ValueError(
        f"No Conv2D layer found in model: {model.name}"
    )


effnet_conv = get_last_conv_layer(effnet_model)
mobilenet_conv = get_last_conv_layer(mobilenet_model)
xception_conv = get_last_conv_layer(xception_bigru)

print(
    f"Grad-CAM layers: "
    f"{effnet_conv}, {mobilenet_conv}, {xception_conv}"
)


# --------------------------------------------------
# Preprocessing — follows the Colab training pipeline
# --------------------------------------------------

def preprocess_image(image_bytes: bytes, img_size: int):
    image = tf.io.decode_image(
        image_bytes,
        channels=3,
        expand_animations=False,
    )

    image = tf.image.resize(image, [img_size, img_size])
    image = tf.cast(image, tf.float32)

    # Important: do not divide by 255.
    # The training notebook uses float32 pixel values
    # without manual normalization.

    return tf.expand_dims(image, axis=0)


# --------------------------------------------------
# Grad-CAM
# --------------------------------------------------

def compute_gradcam(model, img_array, conv_layer_name):
    grad_model = tf.keras.Model(
        inputs=model.inputs,
        outputs=[
            model.get_layer(conv_layer_name).output,
            model.output,
        ],
    )

    with tf.GradientTape() as tape:
        conv_outputs, predictions = grad_model(
            tf.cast(img_array, tf.float32),
            training=False,
        )

        pred_class = tf.argmax(predictions[0])
        class_score = predictions[:, pred_class]

    gradients = tape.gradient(class_score, conv_outputs)

    if gradients is None:
        raise RuntimeError(
            f"Could not calculate Grad-CAM for {model.name}"
        )

    pooled_grads = tf.reduce_mean(
        gradients, axis=(0, 1, 2)
    )

    conv_outputs = conv_outputs[0]

    heatmap = conv_outputs @ pooled_grads[..., tf.newaxis]
    heatmap = tf.squeeze(heatmap)
    heatmap = tf.maximum(heatmap, 0)

    max_value = tf.reduce_max(heatmap)

    heatmap = tf.math.divide_no_nan(heatmap, max_value)

    return heatmap.numpy()


def overlay_gradcam(image_bytes, heatmap, alpha=0.4):
    image = cv2.imdecode(
        np.frombuffer(image_bytes, dtype=np.uint8),
        cv2.IMREAD_COLOR,
    )

    if image is None:
        raise ValueError("Could not decode the uploaded image.")

    image = cv2.cvtColor(image, cv2.COLOR_BGR2RGB)
    image = cv2.resize(image, (224, 224))

    heatmap = cv2.resize(heatmap, (224, 224))

    colored_heatmap = cv2.applyColorMap(
        np.uint8(255 * heatmap),
        cv2.COLORMAP_JET,
    )

    colored_heatmap = cv2.cvtColor(
        colored_heatmap, cv2.COLOR_BGR2RGB
    )

    blended = cv2.addWeighted(
        image, 1 - alpha, colored_heatmap, alpha, 0
    )

    blended = cv2.cvtColor(blended, cv2.COLOR_RGB2BGR)

    success, buffer = cv2.imencode(".png", blended)

    if not success:
        raise RuntimeError("Could not encode Grad-CAM image.")

    return base64.b64encode(buffer).decode("utf-8")


# --------------------------------------------------
# Monte Carlo Dropout uncertainty
# --------------------------------------------------

def mc_dropout_uncertainty(img_array, n_passes=50):
    predictions = []

    for _ in range(n_passes):
        # training=True activates dropout for stochastic passes.
        prediction = mobilenet_model(
            img_array, training=True
        )
        predictions.append(prediction.numpy())

    predictions = np.asarray(predictions)  # (passes, 1, classes)

    mean_prediction = predictions.mean(axis=0)[0]
    class_uncertainty = predictions.std(axis=0)[0]
    overall_uncertainty = float(class_uncertainty.mean())

    return (
        mean_prediction,
        class_uncertainty,
        overall_uncertainty,
        predictions[:, 0, :],  # samples: (passes, classes)
    )


def interpret_uncertainty(value):
    if value < 0.05:
        return "LOW"
    elif value < 0.15:
        return "MEDIUM"
    return "HIGH"


# --------------------------------------------------
# Full clinical pipeline adapted for uploaded images
# --------------------------------------------------

def run_pipeline(image_bytes: bytes) -> dict:
    models_config = [
        ("EfficientNetB3", effnet_model, effnet_conv, 224),
        ("MobileNetV3Large", mobilenet_model, mobilenet_conv, 224),
        ("Xception_BiGRU", xception_bigru, xception_conv, 299),
    ]

    model_results = {}
    predicted_classes = []
    gradcam_images = {}

    # Step 1: predictions and Grad-CAM for all models
    for name, model, conv_layer, img_size in models_config:
        img_array = preprocess_image(image_bytes, img_size)

        predictions = model.predict(img_array, verbose=0)[0]

        pred_class = int(np.argmax(predictions))
        confidence = float(predictions[pred_class])

        model_results[name] = {
            "predicted_class": CLASS_NAMES[pred_class],
            "predicted_index": pred_class,
            "confidence": round(confidence, 4),
            "all_probabilities": {
                CLASS_NAMES[i]: round(float(predictions[i]), 4)
                for i in range(NUM_CLASSES)
            },
        }

        predicted_classes.append(pred_class)

        heatmap = compute_gradcam(
            model, img_array, conv_layer
        )

        gradcam_images[name] = overlay_gradcam(
            image_bytes, heatmap
        )

    # Step 2: agreement and confidence
    all_agree = len(set(predicted_classes)) == 1

    all_confident = all(
        result["confidence"] >= CONFIDENCE_THRESHOLD
        for result in model_results.values()
    )

    # Step 3: MC Dropout on MobileNet at 224 x 224
    img_224 = preprocess_image(image_bytes, IMG_SIZE_224)

    _, class_uncertainty, overall_uncertainty, mc_samples = (
        mc_dropout_uncertainty(img_224, n_passes=50)
    )

    # Additive: MC mean distribution and its entropy (bits, max 2.0 for 4 classes)
    mc_mean = mc_samples.mean(axis=0)
    entropy_bits = float(
        -np.sum(mc_mean * np.log2(np.clip(mc_mean, 1e-12, 1.0)))
    )

    uncertainty_label = interpret_uncertainty(
        overall_uncertainty
    )

    low_uncertainty = (
        overall_uncertainty < UNCERTAINTY_THRESHOLD
    )

    # Step 4: combined review flag
    if all_agree and all_confident and low_uncertainty:
        flag = "AUTO_CLASSIFIED"
        reason = None
    else:
        flag = "NEEDS_SPECIALIST_REVIEW"
        reasons = []

        if not all_agree:
            reasons.append("Model disagreement")

        if not all_confident:
            reasons.append("Low model confidence")

        if not low_uncertainty:
            reasons.append(
                f"High MC uncertainty ({overall_uncertainty:.3f})"
            )

        reason = " + ".join(reasons)

    # Step 5: retain the notebook's MobileNet primary prediction
    consensus = model_results["MobileNetV3Large"]["predicted_class"]

    return {
        "consensus_stage": consensus,
        "flag": flag,
        "reason": reason,
        "model_results": model_results,
        "mc_dropout": {
            "overall_uncertainty": round(
                overall_uncertainty, 4
            ),
            "uncertainty_label": uncertainty_label,
            "n_passes": 50,
            "per_class_uncertainty": {
                CLASS_NAMES[i]: round(
                    float(class_uncertainty[i]), 4
                )
                for i in range(NUM_CLASSES)
            },
            # --- new, additive fields ---
            "entropy_bits": round(entropy_bits, 4),
            "mean_probabilities": {
                CLASS_NAMES[i]: round(float(mc_mean[i]), 4)
                for i in range(NUM_CLASSES)
            },
            "samples": np.round(mc_samples, 4).tolist(),
        },
        "agreement": {
            "all_agree": all_agree,
            "all_confident": all_confident,
            "low_uncertainty": low_uncertainty,
        },
        "gradcam_images": gradcam_images,
    }