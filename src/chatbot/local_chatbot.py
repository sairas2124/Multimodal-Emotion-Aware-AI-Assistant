import random

def generate_response(emotion: str, user_text: str) -> str:
    emotion = emotion.lower().strip()
    text = user_text.lower().strip()

    # -------------------------
    # keyword-aware responses
    # -------------------------
    if "exam" in text or "test" in text or "study" in text:
        if emotion in ["sad", "angry", "neutral"]:
            return "It sounds like studies may be stressing you out. Try taking one step at a time—you do not have to do everything at once."
        return "You seem positive about your studies. Keep going, and stay consistent."

    if "job" in text or "work" in text or "interview" in text:
        if emotion in ["sad", "angry"]:
            return "Work-related pressure can feel heavy. Try to slow down, breathe, and focus on the next small step."
        return "You seem motivated about your work journey. Keep building on that energy."

    if "friend" in text or "family" in text or "relationship" in text or "love" in text:
        if emotion == "sad":
            return "Relationships can deeply affect emotions. I am here for you—do you want to share more about what happened?"
        if emotion == "happy":
            return "That sounds meaningful and positive. It is nice to hear something good is happening in your relationships."

    # -------------------------
    # emotion-based responses
    # -------------------------
    responses = {
        "happy": [
            "You seem happy and positive right now. That is wonderful to see.",
            "I can feel a positive vibe from you. Keep enjoying this moment.",
            "You look emotionally uplifted. I am glad things seem to be going well."
        ],
        "sad": [
            "It seems like you may be feeling low right now. I am here with you.",
            "I sense some sadness. You do not have to carry everything alone.",
            "It looks like this moment feels heavy. Take it slowly, and be kind to yourself."
        ],
        "angry": [
            "You seem frustrated or upset. Try taking a deep breath before reacting.",
            "I can sense anger or tension. It may help to pause for a moment and reset.",
            "It feels like something has disturbed you. If you want, you can tell me what happened."
        ],
        "neutral": [
            "You seem calm or balanced right now.",
            "Your emotion looks neutral at the moment. Let us keep going.",
            "You appear emotionally steady. Tell me more if you would like."
        ],
        "fear": [
            "You seem a little uneasy or worried. It is okay to take things one step at a time.",
            "I sense some fear or nervousness. Try to slow down and ground yourself."
        ],
        "surprise": [
            "You seem surprised. Something unexpected may have happened.",
            "That looks like a surprised reaction. Was something unexpected going on?"
        ],
        "disgust": [
            "You seem uncomfortable or displeased about something.",
            "I can sense a negative reaction. Want to tell me what caused it?"
        ]
    }

    if emotion in responses:
        return random.choice(responses[emotion])

    return "I am here to support you. Tell me more about how you are feeling."