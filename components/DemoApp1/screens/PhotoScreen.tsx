"use client";

import type { DemoKey } from "../../DemoApp/demoKeys";
import React, { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Skeleton } from "components/Server/Skeleton";
import { AnimatePresence, motion } from "framer-motion";
import XdIcon from "../../DemoApp/XdIcon";
import { useAppStore } from "store";
import auth from "services/auth";
import { LogError } from "utils/functions";
import { useDemoNav } from "../screenNav";
import { useProfileData } from "../useProfileData";
import Toast, { useToast } from "../chat/Toast";
import { C, fill, lineBox, top } from "../demo1Layout";
import { SHEET_TRANSITION } from "./buyMotion";
import {
  Layer,
  ScreenHeader,
  ScreenPage,
  Stroke,
  WhyCard,
  WideButton,
  fromCentre,
} from "../ui";
import { XD_ICON_SIZE, type XdIconName } from "../../DemoApp/xdIcons";
import type { CropPhoto } from "./PhotoCrop";
import { usesLiveCamera } from "./PhotoCamera";

const boxSkeleton = () => <Skeleton height={350} borderRadius={30} />;
// The editor and the live camera load with the first photo.
const PhotoCrop = dynamic(() => import("./PhotoCrop"), { ssr: false, loading: boxSkeleton });
const PhotoCamera = dynamic(() => import("./PhotoCamera"), { ssr: false, loading: boxSkeleton });

/**
 * Profile photo — five XD artboards, one screen:
 *
 *   `Home Page – 10`  empty: the 350 x 350 box (radius 30) with the grey user,
 *                     "Choose" and "Take Photo", and the grey card under them;
 *   `Home Page – 12`  picking: a white sheet with a soft top shadow rises from
 *                     y 120 while the phone's own picker is open;
 *   `Home Page – 13`  uploading: the grey try mark turns in the box, and
 *                     "Uploading profile photo …" under it;
 *   `Home Page – 14`  preview: the photo (1.5 white line, shadow 0 3 3 at 16%)
 *                     and "Add & save";
 *   `Home Page – 15`  saved: the photo with Choose, Take Photo and Remove.
 *
 * The picked photo is moved and zoomed in the box (PhotoCrop); the file has no
 * board for that. "Add & save" then does the old photo form's two steps: the
 * cut photo goes to the media server (auth.UpdateProfileImage) while the
 * uploading state shows, and its path goes on the profile
 * (auth.UpdateProfile). "Remove" saves no photo (`image: null`). A refused
 * upload says "File upload failed." and goes back to the photo, so it can be
 * sent again. On a computer "Take Photo" shows the live camera in the box.
 *
 * On /demo the box keeps the file's 40 px to both edges of the screen and
 * the file's 350 px height, so it is a square on a 430 px screen only. The
 * picking sheet is a layer on <body> (`Layer`), as the page scrolls.
 */

type Stage = "empty" | "picking" | "camera" | "uploading" | "preview" | "saved";

export default function PhotoScreen() {
  const { t, back } = useDemoNav();
  const profile = useProfileData();
  const [toast, showToast] = useToast();
  const [stage, setStage] = useState<Stage>(profile.photo ? "saved" : "empty");
  const [draft, setDraft] = useState<string | null>(null);
  /** The picked file, for a picture this browser cannot cut. */
  const [draftFile, setDraftFile] = useState<File | null>(null);
  const crop = useRef<CropPhoto | null>(null);
  /**
   * The photo in the box can be cut (PhotoCrop says so). The cropper is its
   * own chunk and reads the picture first; "Add & save" before that would send
   * the whole photo with no cut.
   */
  const [cropReady, setCropReady] = useState(false);
  /** Counts the uploads and cancels, so an old answer is dropped. */
  const pick = useRef(0);

  // The profile can arrive after the screen opens.
  useEffect(() => {
    if (stage === "empty" || stage === "saved")
      setStage(profile.photo ? "saved" : "empty");
  }, [profile.photo]);

  /** Saves a path on the profile; null removes the photo. */
  const savePhoto = async (path: string | null) => {
    try {
      await auth.UpdateProfile(
        { image: path },
        useAppStore.getState().userProfile,
      );
      return true;
    } catch (error) {
      LogError({ error, scenario: "PhotoScreen save" });
      return false;
    }
  };
  const [showWhy, setShowWhy] = useState(true);
  const chooseRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  const open = (input: HTMLInputElement | null) => {
    if (!input) return;
    setStage("picking");
    input.value = "";
    input.click();
  };

  const onPicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) {
      setStage(profile.photo ? "saved" : "empty");
      return;
    }
    showDraft(file);
  };

  /** The photo in the box, to move and zoom before it is saved. */
  const showDraft = (file: File) => {
    setCropReady(false);
    setDraftFile(file);
    setDraft(URL.createObjectURL(file));
    setStage("preview");
  };

  /** "Add & save": cut, upload, then the path on the profile. */
  const save = async () => {
    if (!draftFile || !cropReady) return;
    const mine = ++pick.current;
    try {
      const file = (await crop.current?.()) ?? draftFile;
      if (mine !== pick.current) return;
      // The cropper leaves the box while the photo uploads; it says "ready" again when it is back.
      setCropReady(false);
      setStage("uploading");
      const res = await auth.UpdateProfileImage(file);
      if (mine !== pick.current) return;
      if (!res?.sub_path) throw new Error("Profile picture upload was refused");
      const ok = await savePhoto(res.sub_path);
      if (mine !== pick.current) return;
      if (!ok) return setStage("preview");
      setDraft(null);
      setDraftFile(null);
      setStage("saved");
    } catch (error) {
      if (mine !== pick.current) return;
      LogError({ error, scenario: "PhotoScreen upload" });
      showToast(t("File upload failed."));
      setStage("preview");
    }
  };

  // The picker was closed without a photo. React has no prop for the input's
  // `cancel` event yet, so it is listened to directly.
  useEffect(() => {
    const inputs = [chooseRef.current, cameraRef.current];
    const onCancelPick = () => setStage(profile.photo ? "saved" : "empty");
    inputs.forEach((input) => input?.addEventListener("cancel", onCancelPick));
    return () =>
      inputs.forEach((input) =>
        input?.removeEventListener("cancel", onCancelPick),
      );
  }, [profile.photo]);

  const cancel = () => {
    pick.current++;
    setDraft(null);
    setDraftFile(null);
    setStage(profile.photo ? "saved" : "empty");
  };

  const photo = stage === "saved" ? profile.photo : draft;
  const showCancel =
    stage === "picking" || stage === "camera" || stage === "uploading" || stage === "preview";

  const actions: { icon: XdIconName; label: DemoKey; onClick: () => void }[] = [
    { icon: "choose", label: "Choose", onClick: () => open(chooseRef.current) },
    {
      icon: "takePhoto",
      label: "Take Photo",
      onClick: () => (usesLiveCamera() ? setStage("camera") : open(cameraRef.current)),
    },
  ];
  if (stage === "saved")
    actions.push({
      icon: "remove",
      label: "Remove",
      onClick: () => {
        void savePhoto(null).then((ok) => ok && setStage("empty"));
      },
    });

  return (
    <ScreenPage
      testId="demo-photo"
      header={
        <ScreenHeader
          title="Profile Photo"
          nudge={1}
          onBack={back}
          action={showCancel ? "Cancel" : undefined}
          onAction={cancel}
          t={t}
        />
      }
      footer={
        <>
          {/* 771 .. 895 in the file: 37 above the bottom. */}
          <AnimatePresence>
            {showWhy && stage === "empty" && (
              <WhyCard
                key="why"
                bottom={37}
                t={t}
                onClose={() => setShowWhy(false)}
              />
            )}
          </AnimatePresence>
          <WideButton
            testId="demo-photo-save"
            label={t("Add & save")}
            visible={stage === "preview"}
            disabled={!cropReady}
            onClick={() => {
              void save();
            }}
          />
          <Toast text={toast} bottom={140} fixed />
        </>
      }
    >
      <input
        ref={chooseRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={onPicked}
      />
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="user"
        className="hidden"
        onChange={onPicked}
      />

      {/* `Home Page – 12`: while the phone's picker is open. A sheet over
          the page, its top edge at design y 120. The layer itself lets taps
          through, so "Cancel" in the header still works, as in the old scaled demo. */}
      <AnimatePresence>
        {stage === "picking" && (
          <Layer key="picking" z={4} className="pointer-events-none">
            <motion.div
              className="absolute left-0 w-full pointer-events-auto"
              style={{
                top: top(120),
                bottom: 0,
                background: C.white,
                borderRadius: "30px 30px 0 0",
                boxShadow: "0 -3px 10px rgba(0,0,0,0.1)",
              }}
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              // The same timing as every sheet (the buy sheet's, Sheet in ui.tsx).
              transition={SHEET_TRANSITION}
            />
          </Layer>
        )}
      </AnimatePresence>

      {/* The box, 350 x 350 at (40, 120), 40 px from both edges. Empty and
          uploading share the grey look with a 0.5 line; a photo gets the
          white line and the shadow. */}
      <div
        className="relative shrink-0 overflow-hidden"
        style={{
          marginTop: 120 - 100,
          marginInlineStart: 40,
          width: fill(40),
          height: 350,
          borderRadius: 30,
          background: C.card,
          boxShadow:
            photo && stage !== "uploading"
              ? "0 3px 3px rgba(0,0,0,0.16)"
              : undefined,
          transition: "box-shadow 0.3s",
        }}
      >
        <AnimatePresence mode="wait" initial={false}>
          {stage === "camera" ? (
            <PhotoCamera
              key="camera"
              label={t("Take Photo")}
              onPhoto={showDraft}
              onFail={(error) => {
                LogError({ error, scenario: "PhotoScreen: the camera could not be opened" });
                // A refusal is not a fault: the shopper can allow the camera and try again.
                const refused = (error as { name?: string } | null)?.name === "NotAllowedError";
                showToast(t(refused ? "Camera access denied" : "Something went wrong"));
                setStage(profile.photo ? "saved" : "empty");
              }}
            />
          ) : stage === "preview" && draft ? (
            <PhotoCrop key={draft} photo={draft} crop={crop} zoomLabel={t("Zoom")} onReady={() => setCropReady(true)} />
          ) : photo && stage !== "uploading" ? (
            <motion.img
              key="photo"
              src={photo}
              alt=""
              initial={{ opacity: 0, scale: 1.04 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.35 }}
              className="absolute inset-0 w-full h-full object-cover"
              style={{ borderRadius: 30 }}
            />
          ) : stage === "uploading" ? (
            <motion.div
              key="uploading"
              className="absolute inset-0 flex items-center justify-center"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              {/* The mark turns while the photo "uploads". 151 x 151 at (139.5, 219.5), the box's centre. */}
              <motion.div
                className="shrink-0"
                animate={{ rotate: 360 }}
                transition={{ repeat: Infinity, duration: 2.4, ease: "linear" }}
              >
                <XdIcon name="uploadingMark" />
              </motion.div>
            </motion.div>
          ) : (
            <motion.div
              key="empty"
              className="absolute inset-0"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              {/* The grey user at (104.68, 162.45): kept at the file's
                  distance from the box's centre. */}
              <XdIcon
                name="avatarBig"
                style={{ marginInlineStart: fromCentre(64.68, 350), marginTop: 42.45 }}
              />
            </motion.div>
          )}
        </AnimatePresence>
        {/* The lines are drawn last, over the photo, which would cover them. */}
        <Stroke
          color={C.line}
          radius={30}
          visible={!(photo && stage !== "uploading")}
        />
        {photo && stage !== "uploading" && (
          <Stroke color={C.white} width={1.5} radius={30} />
        )}
      </div>

      {stage === "uploading" ? (
        <div
          className="flex shrink-0 justify-center items-center"
          style={{ marginTop: 490 - 470, height: 18 }}
        >
          <XdIcon name="uploadingIcon" />
          <span
            className="font-normal"
            style={{
              marginInlineStart: 6,
              fontSize: 14,
              lineHeight: `${lineBox(14)}px`,
              color: C.hint,
            }}
          >
            {t("Uploading profile photo …")}
          </span>
        </div>
      ) : (
        // Icons 20 x 20 at y 490 (20 under the box), labels 11 px on baseline
        // 527, each label centred under its icon, the icons 88 apart. Two
        // actions centre on 167 and 255 — the pair sits 4 px left of the
        // middle in the file, hence the padding. Three centre on 126, 214 and
        // 303: the row sits 1 px left of the middle, and "Remove" is 1 px
        // further right.
        <div
          className="flex shrink-0 justify-center"
          style={{
            marginTop: 490 - 470,
            gap: 28,
            paddingInlineEnd: stage === "saved" ? 2 : 8,
          }}
        >
          {actions.map((action) => (
            <motion.button
              key={action.label}
              type="button"
              data-pw={`demo-photo-${action.label.toLowerCase().replace(" ", "-")}`}
              whileTap={{ scale: 0.92 }}
              onClick={action.onClick}
              className="relative flex flex-col items-center cursor-pointer"
              style={{
                width: 60,
                marginInlineStart: action.icon === "remove" ? 1 : undefined,
              }}
            >
              <XdIcon name={action.icon} className="shrink-0" />
              <span
                className="block shrink-0 font-normal whitespace-nowrap"
                style={{
                  marginTop: 527 - 11 - 490 - XD_ICON_SIZE[action.icon].h,
                  fontSize: 11,
                  lineHeight: `${lineBox(11)}px`,
                  color: C.ink,
                }}
              >
                {t(action.label)}
              </span>
            </motion.button>
          ))}
        </div>
      )}
    </ScreenPage>
  );
}
