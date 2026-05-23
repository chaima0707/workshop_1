from ultralytics import YOLO
from flask import Flask, request, jsonify
from PIL import Image
import io
import os 

app = Flask(__name__)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
model = YOLO(os.path.join(BASE_DIR, "best.pt"))

# Calorie database (kcal per 100g)
CALORIE_DB = {
    "rice": 130,
    "carrot": 41,
    "broccoli": 34,
    "tomato": 18,
    "chicken": 165,
    "steak": 271,
    "bread": 265,
    "potato": 77,
    "corn": 96,
    "egg": 155,
    "coffee": 2,
    "blueberry": 57,
}

DEFAULT_PORTION_G = 100


@app.route("/api/analyze", methods=["POST"])
def analyze():
    try:
        if "image" not in request.files:
            return jsonify({"error": "No image uploaded"}), 400

        file = request.files["image"]

        image = Image.open(io.BytesIO(file.read())).convert("RGB")

        results = model(image, conf=0.25)

        detected = []
        total_kcal = 0

        if len(results[0].boxes) == 0:
            return jsonify({
                "items": [],
                "total": {
                    "calories": 0,
                    "protein": 0,
                    "carbs": 0,
                    "fat": 0,
                    "fiber": 0
                }
            })

        for box in results[0].boxes:
            cls_id = int(box.cls[0])
            food_name = model.names[cls_id]
            confidence = float(box.conf[0])

            kcal_100g = CALORIE_DB.get(food_name, 50)
            kcal = kcal_100g * DEFAULT_PORTION_G / 100

            detected.append({
                "name": food_name,
                "confidence": round(confidence * 100, 1),
                "portion_g": DEFAULT_PORTION_G,
                "calories": round(kcal, 1)
            })

            total_kcal += kcal

        return jsonify({
            "items": detected,
            "total": {
                "calories": round(total_kcal, 1),
                "protein": 0,
                "carbs": 0,
                "fat": 0,
                "fiber": 0
            }
        })

    except Exception as e:
        return jsonify({
            "error": "Server crashed",
            "details": str(e)
        }), 500


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5001, debug=False)