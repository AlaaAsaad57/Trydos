import Skeleton from "react-loading-skeleton";

/**
 * What the settings page shows while the signed-in part (SettingsAccount) is
 * still on its way: the profile card, the seller row and the orders / wallet
 * pair, at the sizes the real parts draw. The same boxes as the tap loader
 * (SettingsLoader) draws for them, so nothing moves when they arrive.
 *
 * Placeholder shapes only. Every `Skeleton` is `inline` because the library
 * appends a `<br />` after each non-inline one, which would land as a stray
 * flex item in these rows.
 */
export default function SettingsAccountSkeleton({ isRtl }: { isRtl: boolean }) {
  const row = isRtl ? "flex-row-reverse" : "flex-row";
  return (
    <div aria-hidden="true" data-pw="settings-account-loader" className="contents">
      {/* Profile card */}
      <div
        className={`w-full flex h-[138px] rounded-[15px] bg-[#F8F8F8] p-[12px] ${row} justify-between overflow-hidden`}
      >
        <div className={`flex flex-col ${isRtl ? "items-end" : "items-start"}`}>
          <Skeleton inline width={15} height={15} borderRadius={4} />
          <div className={`flex ${row} items-end gap-[10px]`}>
            <div className={`flex flex-col mt-[5px] ${isRtl ? "items-end" : "items-start"}`}>
              <Skeleton inline width={118} height={14} borderRadius={4} />
              <span className="mt-[2px] flex">
                <Skeleton inline width={92} height={12} borderRadius={4} />
              </span>
            </div>
            <div className="flex flex-col items-center">
              <Skeleton inline width={16} height={16} borderRadius={999} />
              <span className="mt-[4px] flex">
                <Skeleton inline width={38} height={10} borderRadius={4} />
              </span>
            </div>
          </div>
          <span className="mt-[8px] flex">
            <Skeleton inline width={54} height={12} borderRadius={4} />
          </span>
        </div>
        <Skeleton inline width={70} height={70} borderRadius={12} />
      </div>

      {/* Seller row — matches GoToSellerDashBoard's h-[50px] my-[12px] box */}
      <div className="my-[12px] flex w-full">
        <Skeleton inline width="100%" height={50} borderRadius={15} />
      </div>

      {/* Orders + Wallet */}
      <div className={`flex w-full ${row} mt-[18px] gap-[12px]`}>
        {[0, 1].map((i) => (
          <div
            key={i}
            className={`flex-col w-1/2 h-[94px] bg-[#F8F8F8] rounded-[12px] p-[12px] ${
              isRtl ? "items-end" : ""
            }`}
          >
            <Skeleton inline width={28} height={25} borderRadius={6} />
            <span className="mt-[4px] flex">
              <Skeleton inline width={62} height={14} borderRadius={4} />
            </span>
            <span className="mt-[4px] flex">
              <Skeleton inline width={48} height={12} borderRadius={4} />
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
