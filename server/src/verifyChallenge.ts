/**
 * Independent, server-side verification of the wake challenge.
 *
 * SECURITY — this is the trust anchor for audit finding C-1. The on-chain
 * program cannot inspect a photo, so it trusts THIS function's verdict, carried
 * by the verification-authority co-signature. The phone's on-device ML result
 * is deliberately NOT trusted: the user controls the phone and could fake it.
 *
 * This is a STUB and it FAILS CLOSED — until you implement real verification it
 * rejects every request, unless `ATTEST_SKIP_PHOTO_CHECK=true` is set (local
 * plumbing tests only).
 *
 * To implement for real, pick one:
 *   - Port `app/lib/classifier.ts` (the TFLite ImageNet classifier) to run
 *     server-side on the decoded JPEG, then match the result against the
 *     challenge's expected class indices (see `app/lib/objects.ts`).
 *   - Call a hosted vision API and map its labels to the challenge object.
 *
 * Whatever you choose, it must be something the user cannot influence.
 */
export async function verifyChallenge(
  photoBase64: string,
  challengeId: string
): Promise<boolean> {
  if (process.env.ATTEST_SKIP_PHOTO_CHECK === "true") {
    console.warn(
      `[attest] ATTEST_SKIP_PHOTO_CHECK=true — NOT verifying the photo for ` +
        `challenge "${challengeId}" (DEV ONLY — never enable in production)`
    );
    return true;
  }

  // Referenced so the stub signature stays honest once real logic lands.
  void photoBase64;
  void challengeId;

  throw new Error(
    "verifyChallenge is not implemented — implement real server-side photo " +
      "verification, or set ATTEST_SKIP_PHOTO_CHECK=true for local dev"
  );
}
