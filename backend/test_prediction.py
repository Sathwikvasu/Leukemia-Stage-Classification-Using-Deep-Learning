
from pathlib import Path
from ml_service import run_pipeline
import json

image_path = Path("test_image.jpg")

if not image_path.exists():
    print("ERROR: test_image.jpg was not found in the backend folder.")
else:
    print("Running prediction pipeline...")
    image_bytes = image_path.read_bytes()
    result = run_pipeline(image_bytes)

    # Exclude large Base64 Grad-CAM images from terminal output
    clean_result = {
        key: value
        for key, value in result.items()
        if key != "gradcam_images"
    }

    print("\nPREDICTION RESULT:")
    print(json.dumps(clean_result, indent=2))

    print("\nGrad-CAM images generated:")
    for model_name, image_data in result.get("gradcam_images", {}).items():
        print(f"{model_name}: {'Yes' if image_data else 'No'}")

    print("\nPIPELINE TEST COMPLETED.")
