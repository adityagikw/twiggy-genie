
import { useEffect, useState } from "react";
import {
  getCart,
  removeFromCart,
  addToCart,
  type CartResponse,
} from "../lib/cart";
import {
  previewOrder,
  placeOrder,
  type PreviewResponse,
} from "../lib/orders";
import {
  getRestaurants,
  getRestaurantMenu,
  type Restaurant,
  type Dish,
  type MenuResponse,
} from "../lib/restaurants";
import {
  Sparkles,
  MessageSquarePlus,
  History,
  Settings,
  ShoppingBag,
  Send,
  Plus,
  Clock3,
  UtensilsCrossed,
  ShoppingCart,
  ChevronDown,
  PanelRight,
} from "lucide-react";

const suggestions = [
  "Find the best vegetarian restaurants near me",
  "Order a paneer meal under ₹300",
  "Show me Jain-friendly food options",
];

export default function ChatPage() {
  // Cart state
  const [cartData, setCartData] = useState<CartResponse | null>(null);
  const [cartLoading, setCartLoading] = useState(true);
  const [cartError, setCartError] = useState("");

  // Restaurant state
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [restaurantsLoading, setRestaurantsLoading] = useState(true);
  const [restaurantError, setRestaurantError] = useState("");

  const [selectedRestaurant, setSelectedRestaurant] =
    useState<MenuResponse["restaurant"] | null>(null);

  const [dishes, setDishes] = useState<Dish[]>([]);
  const [menuLoading, setMenuLoading] = useState(false);
  const [menuError, setMenuError] = useState("");

  const [addingDishId, setAddingDishId] = useState<string | null>(null);

  // Order preview state
  const [orderPreview, setOrderPreview] =
    useState<PreviewResponse | null>(null);

  const [previewLoading, setPreviewLoading] = useState(false);
const [placingOrder, setPlacingOrder] = useState(false);
const [orderError, setOrderError] = useState("");
const [orderSuccess, setOrderSuccess] = useState("");

  // Chat state
  const [message, setMessage] = useState("");
  const [chatHistory, setChatHistory] = useState<
  { role: "user" | "model"; text: string }[]
>([]);

const [chatLoading, setChatLoading] = useState(false);
const [chatError, setChatError] = useState("");
{chatError && (
  <p className="text-sm text-red-400">{chatError}</p>
)}

 const [messages, setMessages] = useState<
  { role: "user" | "assistant"; content: string }[]
>([]);

  // Load cart
  async function loadCart() {
    try {
      setCartError("");

      const response = await getCart();
      setCartData(response);
    } catch (error) {
      setCartError(
        error instanceof Error
          ? error.message
          : "Unable to load cart.",
      );
    } finally {
      setCartLoading(false);
    }
  }

  useEffect(() => {
    void loadCart();
  }, []);

  // Load restaurants
  async function loadRestaurants() {
    try {
      setRestaurantError("");
      setRestaurantsLoading(true);

      const response = await getRestaurants();
      setRestaurants(response.restaurants);
    } catch (error) {
      setRestaurantError(
        error instanceof Error
          ? error.message
          : "Unable to load restaurants.",
      );
    } finally {
      setRestaurantsLoading(false);
    }
  }

  useEffect(() => {
    void loadRestaurants();
  }, []);

  // Select restaurant and load menu
  async function handleSelectRestaurant(restaurantId: string) {
    try {
      setMenuError("");
      setMenuLoading(true);
      setSelectedRestaurant(null);
      setDishes([]);

      const response = await getRestaurantMenu(restaurantId);

      setSelectedRestaurant(response.restaurant);
      setDishes(response.dishes);
    } catch (error) {
      setMenuError(
        error instanceof Error
          ? error.message
          : "Unable to load menu.",
      );
    } finally {
      setMenuLoading(false);
    }
  }

  // Add dish to cart
  async function handleAddDish(dishId: string) {
    try {
      setAddingDishId(dishId);
      setCartError("");

      await addToCart(dishId);
      await loadCart();

      // Existing preview becomes outdated when the cart changes.
      setOrderPreview(null);
      setOrderError("");
    } catch (error) {
      setCartError(
        error instanceof Error
          ? error.message
          : "Unable to add dish.",
      );
    } finally {
      setAddingDishId(null);
    }
  }

  // Remove dish from cart
  async function handleRemoveItem(dishId: string) {
    try {
      setCartError("");

      await removeFromCart(dishId);
      await loadCart();

      // Existing preview becomes outdated when the cart changes.
      setOrderPreview(null);
      setOrderError("");
    } catch (error) {
      setCartError(
        error instanceof Error
          ? error.message
          : "Unable to remove item.",
      );
    }
  }

  // Generate order preview
  async function handlePreviewOrder() {
    try {
      setPreviewLoading(true);
      setOrderError("");
      setOrderSuccess("");

      const response = await previewOrder();
      setOrderPreview(response);
    } catch (error) {
      setOrderPreview(null);

      setOrderError(
        error instanceof Error
          ? error.message
          : "Unable to preview your order.",
      );
    } finally {
      setPreviewLoading(false);
    }
  }
  // Confirm and place order
async function handleConfirmOrder() {
  if (!orderPreview || placingOrder) return;

  const total = orderPreview.order.totalAmount;

  const confirmed = window.confirm(
    `Are you sure you want to place this order for ₹${total.toFixed(2)}?`,
  );

  if (!confirmed) return;

  let extraConfirmation = false;

  if (total > 2000) {
    extraConfirmation = window.confirm(
      "Your order exceeds ₹2,000. Confirm again to proceed.",
    );

    if (!extraConfirmation) return;
  }

  try {
    setPlacingOrder(true);
    setOrderError("");
    setOrderSuccess("");

    const response = await placeOrder(
      orderPreview.confirmationId,
      extraConfirmation,
    );

    setOrderSuccess(
      `Order placed successfully! Order ID: ${response.order.id}`,
    );

    setOrderPreview(null);

    await loadCart();
  } catch (error) {
    setOrderError(
      error instanceof Error
        ? error.message
        : "Unable to place your order.",
    );
  } finally {
    setPlacingOrder(false);
  }
}

  // Send chat message
  async function handleSend() {
  const trimmedMessage = message.trim();

  if (!trimmedMessage || chatLoading) return;

  const token = sessionStorage.getItem("twiggy_token");

  if (!token) {
    setChatError("Session expired. Please log in again.");
    return;
  }

  const updatedHistory = [
    ...chatHistory,
    { role: "user" as const, text: trimmedMessage },
  ];

  setMessages((previous) => [
    ...previous,
    { role: "user", content: trimmedMessage },
  ]);

  setMessage("");
  setChatLoading(true);
  setChatError("");

  try {
    const response = await fetch("http://localhost:4000/api/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        message: trimmedMessage,
        history: chatHistory,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Unable to contact Twiggy Genie.");
    }

    setMessages((previous) => [
      ...previous,
      { role: "assistant", content: data.reply },
    ]);

    setChatHistory([
      ...updatedHistory,
      { role: "model", text: data.reply },
    ]);

  } catch (error) {
    setChatError(
      error instanceof Error ? error.message : "Something went wrong.",
    );
  } finally {
    setChatLoading(false);
  }
}

  return (
    <div className="flex h-screen overflow-hidden bg-[#090d18] text-slate-100">

      {/* Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-white/10 bg-[#0d1220] p-5 md:flex">

        <div className="mb-10 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500">
            <UtensilsCrossed size={21} className="text-white" />
          </div>

          <div>
            <h1 className="text-lg font-bold tracking-tight">
              Twiggy Genie
            </h1>
            <p className="text-xs text-slate-500">
              AI Food Assistant
            </p>
          </div>
        </div>

        <button className="flex items-center gap-3 rounded-xl bg-emerald-500 px-4 py-3 text-sm font-semibold text-white transition hover:bg-emerald-600">
          <MessageSquarePlus size={18} />
          New conversation
        </button>

        <div className="mt-9">
          <p className="mb-4 text-xs font-semibold uppercase tracking-wider text-slate-500">
            Workspace
          </p>

          <nav className="space-y-2">
            <button className="flex w-full items-center gap-3 rounded-lg bg-white/5 px-3 py-3 text-sm text-emerald-400">
              <Sparkles size={18} />
              AI Assistant
            </button>

            <button className="flex w-full items-center gap-3 rounded-lg px-3 py-3 text-sm text-slate-400 transition hover:bg-white/5 hover:text-white">
              <History size={18} />
              Recent orders
            </button>

            <button className="flex w-full items-center gap-3 rounded-lg px-3 py-3 text-sm text-slate-400 transition hover:bg-white/5 hover:text-white">
              <ShoppingBag size={18} />
              My orders
            </button>
          </nav>
        </div>

        <div className="mt-auto border-t border-white/10 pt-5">
          <button className="flex w-full items-center gap-3 rounded-lg px-3 py-3 text-sm text-slate-400 transition hover:bg-white/5 hover:text-white">
            <Settings size={18} />
            Settings
          </button>

          <div className="mt-4 flex items-center gap-3 rounded-xl bg-white/5 p-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-500/20 text-sm font-bold text-emerald-400">
              A
            </div>

            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">My Account</p>
              <p className="text-xs text-slate-500">Food explorer</p>
            </div>

            <ChevronDown size={16} className="text-slate-500" />
          </div>
        </div>
      </aside>

      {/* Main Chat Area */}
      <main className="flex min-w-0 flex-1 flex-col">

        {/* Header */}
        <header className="flex h-[72px] shrink-0 items-center justify-between border-b border-white/10 px-5 md:px-8">
          <div>
            <h2 className="font-semibold">AI Assistant</h2>
            <p className="text-xs text-slate-500">
              Your personal food ordering companion
            </p>
          </div>

          <div className="flex items-center gap-2 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3 py-1.5">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            <span className="text-xs font-medium text-emerald-400">
              Ready to help
            </span>
          </div>
        </header>

        {/* Restaurant Browser */}
        <div className="shrink-0 border-b border-white/10 px-5 py-5 md:px-10">
          <div className="mx-auto max-w-3xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="font-semibold">Explore Restaurants</h3>
                <p className="mt-1 text-xs text-slate-500">
                  Restaurants available in your city
                </p>
              </div>

              <button
                onClick={() => void loadRestaurants()}
                className="text-xs text-emerald-400 hover:text-emerald-300"
              >
                Refresh
              </button>
            </div>

            {restaurantsLoading ? (
              <p className="text-sm text-slate-500">
                Loading restaurants...
              </p>
            ) : restaurantError ? (
              <p className="text-sm text-red-400">
                {restaurantError}
              </p>
            ) : (
              <div className="flex gap-3 overflow-x-auto pb-3">
                {restaurants.map((restaurant) => (
                  <button
                    key={restaurant.id}
                    onClick={() =>
                      void handleSelectRestaurant(restaurant.id)
                    }
                    className={`min-w-48 rounded-xl border p-4 text-left transition ${
                      selectedRestaurant?.id === restaurant.id
                        ? "border-emerald-500 bg-emerald-500/10"
                        : "border-white/10 bg-white/[0.03] hover:border-emerald-500/40"
                    }`}
                  >
                    <p className="font-medium text-slate-200">
                      {restaurant.name}
                    </p>

                    <p className="mt-1 text-xs text-slate-400">
                      {restaurant.cuisine}
                    </p>

                    <div className="mt-3 flex items-center justify-between gap-2">
                      <span className="text-xs text-amber-400">
                        ★ {restaurant.rating}
                      </span>

                      <span
                        className={`text-xs ${
                          restaurant.isOpen
                            ? "text-emerald-400"
                            : "text-red-400"
                        }`}
                      >
                        {restaurant.isOpen ? "Open" : "Closed"}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Selected Restaurant Menu */}
        {(selectedRestaurant || menuLoading || menuError) && (
          <div className="shrink-0 border-b border-white/10 px-5 py-5 md:px-10">
            <div className="mx-auto max-w-3xl">
              {menuLoading ? (
                <p className="text-sm text-slate-400">
                  Loading menu...
                </p>
              ) : menuError ? (
                <p className="text-sm text-red-400">
                  {menuError}
                </p>
              ) : selectedRestaurant ? (
                <>
                  <div className="mb-4 flex items-center justify-between">
                    <div>
                      <h3 className="font-semibold">
                        {selectedRestaurant.name}
                      </h3>
                      <p className="mt-1 text-xs text-slate-500">
                        {selectedRestaurant.cuisine} · {selectedRestaurant.city}
                      </p>
                    </div>

                    <button
                      onClick={() => {
                        setSelectedRestaurant(null);
                        setDishes([]);
                      }}
                      className="text-xs text-slate-400 hover:text-white"
                    >
                      Close menu
                    </button>
                  </div>

                  {dishes.length === 0 ? (
                    <p className="text-sm text-slate-500">
                      No dishes available for your dietary preferences.
                    </p>
                  ) : (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {dishes.map((dish) => (
                        <div
                          key={dish.id}
                          className="rounded-xl border border-white/10 bg-white/[0.03] p-4"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="text-sm font-medium text-slate-200">
                                {dish.name}
                              </p>
                              <p className="mt-1 text-xs text-slate-500">
                                {dish.vegType} · {dish.prepMinutes} min
                              </p>
                            </div>

                            <span className="whitespace-nowrap text-sm font-semibold text-emerald-400">
                              ₹{dish.price}
                            </span>
                          </div>

                          <div className="mt-3 flex items-center justify-between">
                            <span className="text-xs text-amber-400">
                              ★ {dish.rating}
                            </span>

                            <button
                              onClick={() => void handleAddDish(dish.id)}
                              disabled={
                                !selectedRestaurant.isOpen ||
                                addingDishId === dish.id
                              }
                              className="rounded-lg bg-emerald-500 px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              {addingDishId === dish.id
                                ? "Adding..."
                                : "Add to cart"}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : null}
            </div>
          </div>
        )}

        {/* Conversation */}
        <section className="flex flex-1 flex-col overflow-y-auto px-5 py-8 md:px-10">
          <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col">
            {messages.length === 0 ? (
              <div className="my-auto py-10">
                <div className="mb-6 flex h-14 w-14 items-center justify-center rounded-2xl border border-emerald-500/20 bg-emerald-500/10">
                  <Sparkles size={28} className="text-emerald-400" />
                </div>

                <p className="mb-3 text-sm font-medium text-emerald-400">
                  YOUR FOOD, YOUR WAY
                </p>

                <h2 className="max-w-xl text-3xl font-bold leading-tight tracking-tight md:text-4xl">
                  What are you craving today?
                </h2>

                <p className="mt-4 max-w-lg leading-7 text-slate-400">
                  Tell me what you want to eat. I'll help you discover
                  restaurants, explore menus and prepare your order.
                </p>

                <div className="mt-9 space-y-3">
                  <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Try asking
                  </p>

                  {suggestions.map((suggestion) => (
                    <button
                      key={suggestion}
                      onClick={() => setMessage(suggestion)}
                      className="flex w-full items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4 text-left text-sm text-slate-300 transition hover:border-emerald-500/40 hover:bg-emerald-500/5"
                    >
                      {suggestion}
                      <Plus size={17} className="shrink-0 text-slate-500" />
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-6">
                {messages.map((item, index) => (
                  <div key={index} className="flex justify-end">
                    <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-emerald-500 px-5 py-3 text-sm leading-6 text-white">
                      {item.content}
                    </div>
                  </div>
                ))}

                <div className="flex gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10">
                    <Sparkles size={18} className="text-emerald-400" />
                  </div>

                  <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm leading-6 text-slate-400">
                    Your message has been added. AI assistant integration
                    will be connected in the next stage.
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Message Input */}
        <div className="shrink-0 px-5 pb-6 md:px-10">
          <div className="mx-auto max-w-3xl">
            <div className="flex items-end gap-3 rounded-2xl border border-white/10 bg-[#111827] p-3 shadow-xl shadow-black/20 focus-within:border-emerald-500/40">
              <button
                className="mb-2 rounded-lg p-2 text-slate-500 transition hover:bg-white/5 hover:text-white"
                title="Add"
              >
                <Plus size={20} />
              </button>

              <textarea
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    handleSend();
                  }
                }}
                rows={1}
                placeholder="Ask Twiggy Genie anything about food..."
                className="max-h-32 min-h-11 flex-1 resize-none bg-transparent py-3 text-sm text-white outline-none placeholder:text-slate-500"
              />

              <button
                onClick={handleSend}
                disabled={!message.trim()}
                className="mb-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-white transition hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-40"
                title="Send message"
              >
                <Send size={18} />
              </button>
            </div>

            <p className="mt-3 text-center text-xs text-slate-600">
              Twiggy Genie can make mistakes. Review your cart before placing an order.
            </p>
          </div>
        </div>
      </main>

      {/* Cart Panel */}
      <aside className="hidden w-80 shrink-0 flex-col border-l border-white/10 bg-[#0d1220] xl:flex">
        <div className="flex h-[72px] items-center justify-between border-b border-white/10 px-6">
          <div className="flex items-center gap-3">
            <ShoppingCart size={19} className="text-emerald-400" />
            <h2 className="font-semibold">Your Cart</h2>
          </div>

          <span className="rounded-full bg-white/10 px-2.5 py-1 text-xs text-slate-400">
            {cartData?.totalItems ?? 0} items
          </span>
        </div>

        {/* Scrollable Cart Content */}
        <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-6 py-5">
          {cartLoading ? (
            <p className="text-center text-sm text-slate-500">
              Loading your cart...
            </p>
          ) : cartError ? (
            <p className="text-center text-sm text-red-400">
              {cartError}
            </p>
          ) : cartData?.cart?.items.length ? (
            <>
              {cartData.cart.restaurant && (
                <p className="text-xs font-medium text-slate-400">
                  {cartData.cart.restaurant.name}
                </p>
              )}

              {cartData.cart.items.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-white/10 bg-white/[0.03] p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium text-slate-200">
                        {item.dish.name}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        ₹{item.dish.price.toFixed(2)} × {item.quantity}
                      </p>
                    </div>

                    <p className="whitespace-nowrap text-sm font-semibold text-slate-200">
                      ₹{(item.dish.price * item.quantity).toFixed(2)}
                    </p>
                  </div>

                  <button
                    onClick={() => void handleRemoveItem(item.dishId)}
                    className="mt-3 text-xs text-red-400 transition hover:text-red-300"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center text-center">
              <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-white/5">
                <ShoppingBag size={28} className="text-slate-500" />
              </div>

              <h3 className="font-semibold">Your cart is empty</h3>

              <p className="mt-2 text-sm leading-6 text-slate-500">
                Discover delicious food and ask Twiggy Genie to add your
                favourite dishes here.
              </p>
            </div>
          )}

          {/* Order Error */}
          {orderError && (
            <div className="rounded-lg border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-400">
              {orderError}
            </div>
          )}

          {/* Order Success */}
          {orderSuccess && (
            <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/10 p-3 text-sm text-emerald-400">
              {orderSuccess}
            </div>
          )}

          {/* Order Preview */}
          {orderPreview && (
            <div className="rounded-xl border border-emerald-500/30 bg-slate-800 p-4">
              <h3 className="mb-3 text-base font-semibold text-white">
                Order Preview
              </h3>

              <p className="mb-2 text-sm text-slate-300">
                {orderPreview.order.restaurant.name}
              </p>

              <div className="space-y-2 border-y border-white/10 py-3">
                {orderPreview.order.items.map((item) => (
                  <div
                    key={item.dishId}
                    className="flex justify-between gap-3 text-sm"
                  >
                    <span className="text-slate-300">
                      {item.name} × {item.quantity}
                    </span>

                    <span className="text-white">
                      ₹{item.subtotal.toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="mt-3 space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-slate-400">
                    Delivery address
                  </span>
                </div>

                <p className="text-slate-300">
                  {orderPreview.order.deliveryAddress}
                </p>

                <div className="flex justify-between">
                  <span className="text-slate-400">
                    Estimated delivery
                  </span>

                  <span className="text-white">
                    {orderPreview.order.estimatedMinutes} min
                  </span>
                </div>

                <div className="flex justify-between">
                  <span className="text-slate-400">
                    Preparation time
                  </span>

                  <span className="text-white">
                    {orderPreview.order.preparationMinutes} min
                  </span>
                </div>

                <div className="flex justify-between border-t border-white/10 pt-3 font-semibold">
                  <span className="text-white">Total</span>

                  <span className="text-emerald-400">
                    ₹{orderPreview.order.totalAmount.toFixed(2)}
                  </span>
                </div>
              </div>

              <p className="mt-3 text-xs text-amber-400">
                Confirmation required before placing your order.
              </p>

              <p className="mt-2 text-xs text-slate-500">
                Preview expires at{" "}
                {new Date(orderPreview.expiresAt).toLocaleTimeString()}
              </p>
              <button
  onClick={() => void handleConfirmOrder()}
  disabled={placingOrder}
  className="mt-4 w-full rounded-xl bg-emerald-500 py-3 text-sm font-semibold text-white transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
>
  {placingOrder ? "Placing order..." : "Confirm & Place Order"}
</button>
            </div>
          )}
        </div>

        {/* Fixed Cart Footer */}
        <div className="border-t border-white/10 p-6">
          <div className="mb-4 flex items-center justify-between text-sm">
            <span className="text-slate-400">Subtotal</span>

            <span className="font-semibold">
              ₹{(cartData?.totalAmount ?? 0).toFixed(2)}
            </span>
          </div>

          <button
            onClick={() => void handlePreviewOrder()}
            disabled={
              previewLoading ||
              !cartData?.cart ||
              cartData.cart.items.length === 0
            }
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3 text-sm font-semibold text-white transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {previewLoading ? "Preparing preview..." : "Preview order"}
            <Clock3 size={16} />
          </button>

          <p className="mt-3 text-center text-xs text-slate-600">
            Order confirmation required before checkout.
          </p>
        </div>
      </aside>

      {/* Mobile Cart Indicator */}
      <button
        className="fixed bottom-5 right-5 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500 text-white shadow-lg shadow-emerald-900/30 xl:hidden"
        title="Cart"
      >
        <PanelRight size={21} />
      </button>
    </div>
  );
}
