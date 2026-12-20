"use client";

import { usePathname, useRouter } from "next/navigation";
import { translateFunction } from "utils/functions";
import { useAppStore } from "store";

function WalletLinkCard({ isRtl, language, country }) {
  const router = useRouter();
  const pathname = usePathname();
  const { userProfile, user, setLoginOpen } = useAppStore();
  const currentUser = userProfile || user;
  const isNotLoggedIn = !currentUser ||
    currentUser.phone === "0" ||
    currentUser.phone === 0 ||
    currentUser.phone === null ||
    currentUser.phone === undefined ||
    String(currentUser.phone).trim() === "" ||
    String(currentUser.phone).length < 3;
  return (
    <div
      // The wallet page (the new-design wallet with the shopper's wallet).
      data-pw="settings-wallet-card"
      onClick={() => {
        if (!isNotLoggedIn) {
          // The wallet's back arrow steps back here only when it knows it
          // came from here (WalletPage).
          useAppStore.getState().setLastPathname(pathname);
          router.push(`/${country}-${language}/settings/wallet`);
        }
        else setLoginOpen(true);
      }}
      className={`${isNotLoggedIn && "opacity-65"} ${
        isRtl && "items-end"
      } flex-col w-1/2 h-[94px] bg-[#F8F8F8] rounded-[12px] p-[12px]  cursor-pointer`}
      aria-label={translateFunction("Wallet Transactions", language)}
    >
      <img className="w-[25px] h-[25px]" src="/icons/TryDosWalletIcon.svg" />
      <span className="text-[#1D1D1D] text-[14px] regular mt-[4px]">
        {translateFunction("Trydos Wallet", language)}
      </span>
    </div>
  );
}

export default WalletLinkCard;
