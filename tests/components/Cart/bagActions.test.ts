import { beforeEach, expect, it, vi } from "vitest";

// The bag read, held open. The real `fetchData` gives two equal reads one
// answer, so a read that starts while an older one is open gets the older bag.
const open = vi.hoisted(() => [] as Array<(answer: unknown) => void>);
vi.mock("utils/fetchData", () => ({
  fetchData: vi.fn(({ url }: { url: string }) =>
    url === "/cart/cart_shipping"
      ? new Promise((answer) => open.push(answer))
      : Promise.resolve({ success: true, data: {} }),
  ),
}));
vi.mock("services/cart", () => ({ default: { UpdateCart: vi.fn(async () => true) } }));

import { raiseLine } from "components/Cart/bagActions";
import cart from "services/cart";
import { useAppStore } from "store";
import { getCart } from "utils/functions";

const settle = () => new Promise((done) => setTimeout(done, 0));

beforeEach(() => {
  open.length = 0;
  useAppStore.setState({ userProfile: { id: 1 } } as never);
});

it("a line raised while the bag is still being read is read again only after that read is over", async () => {
  // Any part of the app may be reading the bag: the start-up code does too.
  void getCart({ callback: () => {} });
  await settle();
  expect(open.length, "the bag was not read from the core backend").toBe(1);

  void raiseLine({ id: 7, quantity: 1 }, () => {});
  await settle();
  expect(cart.UpdateCart, "the core backend was not asked for the new quantity").toHaveBeenCalled();
  expect(
    open.length,
    "the read after the change started while the older one was open, so it would get the old quantity",
  ).toBe(1);

  open[0]({ success: true, data: { cart: [] } });
  await vi.waitFor(() =>
    expect(open.length, "the bag was never read again after the change").toBe(2),
  );
});
