import { useState, useEffect, useMemo, useRef } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import {
  Loader2,
  Minus,
  Plus,
  Truck,
  CreditCard,
  QrCode,
  Wallet,
  Banknote,
  MapPin,
  ShieldCheck,
  CheckCircle2,
  Package,
  Store,
  AlertCircle,
  Star,
  Trash2,
  BookmarkCheck,
  Home,
} from "lucide-react";
import { get, post, patch, del } from "../utils/request";
import { API_ENDPOINTS } from "../utils/endpoints";
import { assetUrl, formatCurrency } from "../utils/api";
import { useCart } from "../context/CartContext";
import { useAuth } from "../context/AuthContext";
import QuantityInput from "../components/ui/QuantityInput";
import BrandLogo from "../components/ui/BrandLogo";
import Navbar from "../components/layout/Navbar";
import Footer from "../components/layout/Footer";

const COURIER_META = {
  jne: { label: "JNE", badge: "bg-blue-50 text-blue-700 border-blue-200" },
  jnt: { label: "J&T", badge: "bg-red-50 text-red-700 border-red-200" },
  sicepat: {
    label: "SiCepat",
    badge: "bg-rose-50 text-rose-700 border-rose-200",
  },
  ide: {
    label: "ID Express",
    badge: "bg-orange-50 text-orange-700 border-orange-200",
  },
  sap: {
    label: "SAP",
    badge: "bg-sky-50 text-sky-700 border-sky-200",
  },
  truck: {
    label: "Truck / Kargo",
    badge: "bg-amber-50 text-amber-800 border-amber-200",
  },
  spx: {
    label: "SPX Express",
    badge: "bg-orange-50 text-orange-700 border-orange-200",
  },
  lion: {
    label: "Lion Parcel",
    badge: "bg-red-50 text-red-700 border-red-200",
  },
};

const isTruckService = (svc) =>
  /TRUCK|JTR|GOKIL|CARGO|DRG|KARGO/i.test(
    `${svc?.service || ""} ${svc?.description || ""}`,
  );

const QRIS_WALLETS = ["gopay", "ovo", "dana", "shopeepay", "linkaja"];
const VA_BANKS = ["bca", "mandiri", "bni", "bri", "bsi", "permata", "cimb"];

export default function Checkout() {
  const { items, total, clearCart, updateQty } = useCart();
  const { user, refreshProfile } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    recipient_name: "",
    recipient_phone: "",
    shipping_address: "",
    notes: "",
  });
  const [paymentType, setPaymentType] = useState("doku_va");
  const submittingRef = useRef(false);
  const idempotencyKeyRef = useRef("");
  const generateIdempotencyKey = () =>
    `chk-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

  const [provinces, setProvinces] = useState([]);
  const [cities, setCities] = useState([]);
  const [districts, setDistricts] = useState([]);
  const [selectedProvince, setSelectedProvince] = useState("");
  const [selectedCity, setSelectedCity] = useState("");
  const [selectedDistrict, setSelectedDistrict] = useState("");
  const [loadingRegion, setLoadingRegion] = useState({
    provinces: false,
    cities: false,
    districts: false,
  });

  // Alamat tersimpan (maks 3 + alamat utama + auto-fill & auto-hitung ongkir)
  const [savedAddresses, setSavedAddresses] = useState([]);
  const [loadingAddresses, setLoadingAddresses] = useState(false);
  const [selectedAddressId, setSelectedAddressId] = useState(null);
  const [savedRegion, setSavedRegion] = useState(null);
  const [addressLabel, setAddressLabel] = useState("Rumah");
  const [savingAddress, setSavingAddress] = useState(false);

  const [courierFilter, setCourierFilter] = useState("all");
  const [shippingServices, setShippingServices] = useState({});
  const [shippingOptions, setShippingOptions] = useState({});
  const [sellerInfo, setSellerInfo] = useState({});
  const [loadingShip, setLoadingShip] = useState(false);
  const [shipError, setShipError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const sellerGroups = useMemo(
    () =>
      items.reduce((acc, item) => {
        if (!acc[item.seller_id]) {
          acc[item.seller_id] = { items: [], weight: 0, name: item.seller_name };
        }
        acc[item.seller_id].items.push(item);
        acc[item.seller_id].weight += (item.weight || 100) * item.quantity;
        return acc;
      }, {}),
    [items],
  );

  const sellerIds = useMemo(() => Object.keys(sellerGroups), [sellerGroups]);

  const destinationId = savedRegion
    ? savedRegion.destination_id
    : selectedDistrict || (districts.length === 0 ? selectedCity : "");
  const destinationType = savedRegion
    ? savedRegion.destination_type
    : selectedDistrict
      ? "district"
      : "city";

  const selectedProvinceName = useMemo(
    () =>
      provinces.find((p) => String(p.id) === String(selectedProvince))?.name ||
      "",
    [provinces, selectedProvince],
  );
  const selectedCityName = useMemo(
    () => cities.find((c) => String(c.id) === String(selectedCity))?.name || "",
    [cities, selectedCity],
  );
  const selectedDistrictName = useMemo(
    () =>
      districts.find((d) => String(d.id) === String(selectedDistrict))?.name ||
      "",
    [districts, selectedDistrict],
  );

  const destinationLabel = useMemo(() => {
    if (savedRegion?.destination_label) return savedRegion.destination_label;
    return [selectedDistrictName, selectedCityName, selectedProvinceName]
      .filter(Boolean)
      .join(", ");
  }, [
    savedRegion,
    selectedProvinceName,
    selectedCityName,
    selectedDistrictName,
  ]);

  const applySavedAddress = (addr) => {
    setSelectedAddressId(addr.id);
    setForm((f) => ({
      ...f,
      recipient_name: addr.recipient_name || "",
      recipient_phone: addr.recipient_phone || "",
      shipping_address: addr.address_detail || "",
    }));
    const destId = addr.destination_id || addr.district_id || addr.city_id || "";
    if (destId) {
      setSavedRegion({
        destination_id: String(destId),
        destination_type: addr.district_id ? "district" : "city",
        destination_label:
          addr.destination_label ||
          [addr.district_name, addr.city_name, addr.province_name]
            .filter(Boolean)
            .join(", "),
        province_id: addr.province_id || "",
        province_name: addr.province_name || "",
        city_id: addr.city_id || "",
        city_name: addr.city_name || "",
        district_id: addr.district_id || "",
        district_name: addr.district_name || "",
      });
    } else {
      setSavedRegion(null);
    }
  };

  const switchToManualAddress = () => {
    setSelectedAddressId(null);
    setSavedRegion(null);
    setShippingServices({});
    setShippingOptions({});
    setForm((f) => ({
      ...f,
      recipient_name: user?.name || "",
      recipient_phone: user?.phone || "",
      shipping_address: "",
    }));
  };

  const loadSavedAddresses = async (autoSelectDefault = false) => {
    if (!user) return;
    setLoadingAddresses(true);
    try {
      const res = await get(API_ENDPOINTS.ADDRESSES.LIST);
      const list = res.data || [];
      setSavedAddresses(list);
      if (autoSelectDefault && list.length > 0) {
        const primary = list.find((a) => a.is_default) || list[0];
        applySavedAddress(primary);
      }
    } catch {
      // ignore if not loaded
    } finally {
      setLoadingAddresses(false);
    }
  };

  useEffect(() => {
    if (user) loadSavedAddresses(true);
  }, [user?.id]);

  const handleSetDefaultAddress = async (e, addr) => {
    e.stopPropagation();
    try {
      await patch(API_ENDPOINTS.ADDRESSES.SET_DEFAULT(addr.id));
      toast.success(`"${addr.label}" dijadikan alamat utama.`);
      loadSavedAddresses(false);
    } catch (err) {
      toast.error(err.message || "Gagal mengatur alamat utama.");
    }
  };

  const handleDeleteAddress = async (e, addr) => {
    e.stopPropagation();
    try {
      await del(API_ENDPOINTS.ADDRESSES.DELETE(addr.id));
      toast.success("Alamat dihapus.");
      if (selectedAddressId === addr.id) {
        switchToManualAddress();
      }
      loadSavedAddresses(selectedAddressId === addr.id);
    } catch (err) {
      toast.error(err.message || "Gagal menghapus alamat.");
    }
  };

  const handleSaveCurrentAddress = async () => {
    if (savedAddresses.length >= 3) {
      return toast.error("Maksimal 3 alamat tersimpan. Hapus salah satu dulu.");
    }
    if (!form.recipient_name || !form.recipient_phone || !form.shipping_address) {
      return toast.error("Lengkapi nama penerima, nomor HP, dan alamat lengkap.");
    }
    if (!destinationId) {
      return toast.error("Pilih provinsi, kota, dan kecamatan terlebih dahulu.");
    }
    setSavingAddress(true);
    try {
      const res = await post(API_ENDPOINTS.ADDRESSES.CREATE, {
        label: addressLabel.trim() || "Rumah",
        recipient_name: form.recipient_name,
        recipient_phone: form.recipient_phone,
        province_id: savedRegion?.province_id || selectedProvince || null,
        province_name: savedRegion?.province_name || selectedProvinceName || null,
        city_id: savedRegion?.city_id || selectedCity || null,
        city_name: savedRegion?.city_name || selectedCityName || null,
        district_id: savedRegion?.district_id || selectedDistrict || null,
        district_name: savedRegion?.district_name || selectedDistrictName || null,
        destination_id: destinationId,
        destination_label: destinationLabel,
        address_detail: form.shipping_address,
        is_default: savedAddresses.length === 0,
      });
      toast.success("Alamat disimpan ke akun Anda!");
      await loadSavedAddresses(false);
      if (res.data) applySavedAddress(res.data);
    } catch (err) {
      toast.error(err.message || "Gagal menyimpan alamat.");
    } finally {
      setSavingAddress(false);
    }
  };

  useEffect(() => {
    if (!items.length) navigate("/cart");
    else if (user) {
      setForm((f) => ({
        ...f,
        recipient_name: f.recipient_name || user.name || "",
        recipient_phone: f.recipient_phone || user.phone || "",
      }));
    }
  }, [user, items.length, navigate]);

  useEffect(() => {
    setLoadingRegion((r) => ({ ...r, provinces: true }));
    get(API_ENDPOINTS.SHIPPING.PROVINCES)
      .then((res) => setProvinces(res.data || []))
      .catch((err) => toast.error(err.message || "Gagal memuat daftar provinsi"))
      .finally(() => setLoadingRegion((r) => ({ ...r, provinces: false })));
  }, []);

  useEffect(() => {
    setCities([]);
    setDistricts([]);
    setSelectedCity("");
    setSelectedDistrict("");
    setShippingServices({});
    setShippingOptions({});
    if (!selectedProvince) return;

    setLoadingRegion((r) => ({ ...r, cities: true }));
    get(API_ENDPOINTS.SHIPPING.CITIES, { province_id: selectedProvince })
      .then((res) => setCities(res.data || []))
      .catch((err) => toast.error(err.message || "Gagal memuat daftar kota"))
      .finally(() => setLoadingRegion((r) => ({ ...r, cities: false })));
  }, [selectedProvince]);

  useEffect(() => {
    setDistricts([]);
    setSelectedDistrict("");
    setShippingServices({});
    setShippingOptions({});
    if (!selectedCity) return;

    setLoadingRegion((r) => ({ ...r, districts: true }));
    get(API_ENDPOINTS.SHIPPING.DISTRICTS, { city_id: selectedCity })
      .then((res) => setDistricts(res.data || []))
      .catch((err) => toast.error(err.message || "Gagal memuat daftar kecamatan"))
      .finally(() => setLoadingRegion((r) => ({ ...r, districts: false })));
  }, [selectedCity]);

  useEffect(() => {
    if (!sellerIds.length) return;
    get(API_ENDPOINTS.SHIPPING.SELLERS_INFO, { ids: sellerIds.join(",") })
      .then((res) => setSellerInfo(res.data || {}))
      .catch(() => {});
  }, [sellerIds.join(",")]);

  useEffect(() => {
    if (!destinationId || !sellerIds.length) return;
    if (loadingRegion.districts) return;

    let cancelled = false;
    setLoadingShip(true);
    setShipError("");

    const nextServices = {};
    const nextOptions = {};

    Promise.all(
      sellerIds.map(async (sellerId) => {
        const group = sellerGroups[sellerId];
        const groupSubtotal = group.items.reduce(
          (sum, it) => sum + (parseFloat(it.price) || 0) * (it.quantity || 1),
          0,
        );
        const res = await post(API_ENDPOINTS.SHIPPING.COST, {
          destination: destinationId,
          destination_label: destinationLabel,
          destination_type: destinationType,
          weight: group.weight,
          item_value: groupSubtotal,
          is_cod: paymentType === "cod",
          seller_id: sellerId,
          courier: "jne:sicepat:ide:sap",
        });

        if (res.shipping_available === false) {
          nextServices[sellerId] = [];
          nextOptions[sellerId] = {
            cod_only: true,
            cost: 0,
            courier: "COD",
            service: "Tanpa ongkir",
            etd: "-",
          };
          return;
        }

        const list = res.data || [];
        nextServices[sellerId] = list;
        if (list.length > 0) {
          const first = list[0];
          nextOptions[sellerId] = {
            cost: first.cost,
            courier: first.code,
            service: first.service,
            etd: first.etd,
            name: first.name,
          };
        }
      }),
    )
      .then(() => {
        if (cancelled) return;
        setShippingServices(nextServices);
        setShippingOptions(nextOptions);
        setCourierFilter("all");
      })
      .catch((err) => {
        if (cancelled) return;
        setShipError(err.message || "Gagal menghitung ongkir RajaOngkir.");
      })
      .finally(() => {
        if (!cancelled) setLoadingShip(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    destinationId,
    destinationType,
    loadingRegion.districts,
    items,
    paymentType,
    sellerIds.join(","),
  ]);

  const selectShippingService = (sellerId, svc) => {
    setShippingOptions((prev) => ({
      ...prev,
      [sellerId]: {
        cost: svc.cost,
        courier: svc.code,
        service: svc.service,
        etd: svc.etd,
        name: svc.name,
      },
    }));
  };

  const totalShipping = Object.values(shippingOptions).reduce(
    (s, o) => s + (parseFloat(o.cost) || 0),
    0,
  );
  const grandTotal = total + totalShipping;
  const userBalance = parseFloat(user?.balance || 0);
  const insufficientBalance =
    paymentType === "balance" && userBalance < grandTotal;

  const shippingReady = sellerIds.every((id) => {
    if (sellerInfo[id] && !sellerInfo[id].has_origin) return true;
    return !!shippingOptions[id];
  });

  const paymentSummaryLabel = {
    doku_qris: "DOKU QRIS",
    doku_va: "DOKU Virtual Account",
    balance: "Saldo Akun",
    cod: "COD (Bayar di Tempat)",
  }[paymentType];

  const ctaLabel = {
    doku_qris: "Bayar dengan QRIS",
    doku_va: "Bayar via Virtual Account",
    balance: "Bayar dengan Saldo",
    cod: "Buat Pesanan COD",
  }[paymentType];

  useEffect(() => {
    // Reset idempotency key hanya ketika keranjang / metode bayar / tujuan berubah
    idempotencyKeyRef.current = generateIdempotencyKey();
  }, [items, paymentType, destinationId]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submittingRef.current || submitting) return;
    if (
      !savedRegion &&
      (!selectedProvince ||
        !selectedCity ||
        (districts.length > 0 && !selectedDistrict))
    ) {
      return toast.error("Pilih provinsi, kota, dan kecamatan tujuan.");
    }
    if (!destinationId) {
      return toast.error("Wilayah tujuan pengiriman belum dipilih.");
    }
    if (!shippingReady) {
      return toast.error("Pilih layanan pengiriman terlebih dahulu.");
    }
    if (insufficientBalance) {
      return toast.error("Saldo tidak mencukupi. Gunakan QRIS atau Virtual Account.");
    }

    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = generateIdempotencyKey();
    }

    submittingRef.current = true;
    setSubmitting(true);
    let redirecting = false;
    try {
      const orderRes = await post(API_ENDPOINTS.ORDERS.CREATE, {
        idempotency_key: idempotencyKeyRef.current,
        items: items.map((i) => ({
          product_id: i.product_id,
          variant_id: i.variant_id,
          quantity: i.quantity,
        })),
        ...form,
        payment_type: paymentType,
        shipping_cod: paymentType === "cod",
        destination_id: destinationId,
        destination_label: destinationLabel,
        province_id: savedRegion?.province_id || selectedProvince || null,
        province_name: savedRegion?.province_name || selectedProvinceName || null,
        city_id: savedRegion?.city_id || selectedCity || null,
        city_name: savedRegion?.city_name || selectedCityName || null,
        district_id: savedRegion?.district_id || selectedDistrict || null,
        district_name: savedRegion?.district_name || selectedDistrictName || null,
        shipping_options: shippingOptions,
      });

      const createdOrders = orderRes.data?.orders || [];
      const createdOrderIds = createdOrders.map((o) => o.id);

      if (["doku", "doku_va", "doku_qris"].includes(paymentType)) {
        const channel =
          paymentType === "doku_va"
            ? "va"
            : paymentType === "doku_qris"
              ? "qris"
              : "all";
        const dokuRes = await post(API_ENDPOINTS.PAYMENTS.DOKU_CREATE, {
          order_ids: createdOrderIds,
          channel,
        });
        await refreshProfile();
        clearCart();
        const paymentUrl = dokuRes.data?.payment_url;
        if (paymentUrl) {
          redirecting = true;
          toast.success("Mengalihkan ke halaman pembayaran DOKU...");
          window.location.href = paymentUrl;
          return;
        }
        toast.success(
          "Pesanan dibuat! Selesaikan pembayaran melalui Pesanan Saya.",
        );
        navigate("/buyer/orders");
        return;
      }

      await refreshProfile();
      clearCart();
      toast.success("Pesanan berhasil dibuat!");
      navigate("/buyer/orders");
    } catch (err) {
      toast.error(err.message || "Gagal memproses checkout.");
    } finally {
      if (!redirecting) {
        submittingRef.current = false;
        setSubmitting(false);
      }
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#F5F6F8]">
      <Navbar />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-20 pt-5 sm:py-7 md:pb-12">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Checkout</h1>
            <p className="text-sm text-gray-500">
              Lengkapi alamat, pilih ekspedisi, dan selesaikan pembayaran dengan aman.
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
            <ShieldCheck size={14} /> Transaksi Terenkripsi DOKU
          </div>
        </div>

        <form onSubmit={handleSubmit} className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-7">
            <section className="card overflow-hidden">
              <div className="flex items-center gap-3 border-b border-gray-100 bg-gray-50/70 px-5 py-3.5">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary-600 text-xs font-bold text-white">
                  1
                </span>
                <div className="flex items-center gap-2">
                  <MapPin size={17} className="text-primary-600" />
                  <h2 className="font-semibold text-gray-900">
                    Alamat &amp; Data Penerima
                  </h2>
                </div>
              </div>
              <div className="space-y-4 p-5">
                {/* Daftar Alamat Tersimpan (Maks 3) */}
                {!loadingAddresses && savedAddresses.length > 0 && (
                  <div className="space-y-2.5 rounded-xl border border-gray-200/80 bg-gray-50/70 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-800">
                        <BookmarkCheck size={14} className="text-primary-600" />
                        Alamat Tersimpan ({savedAddresses.length}/3)
                      </span>
                      <button
                        type="button"
                        onClick={switchToManualAddress}
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                          selectedAddressId === null
                            ? "bg-primary-600 text-white"
                            : "border border-gray-200 bg-white text-gray-700 hover:border-primary-400 hover:text-primary-600"
                        }`}
                      >
                        <Plus size={12} /> Alamat Baru
                      </button>
                    </div>

                    <div className="grid gap-2 sm:grid-cols-1">
                      {savedAddresses.map((addr) => {
                        const active = selectedAddressId === addr.id;
                        return (
                          <div
                            key={addr.id}
                            onClick={() => applySavedAddress(addr)}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                applySavedAddress(addr);
                              }
                            }}
                            className={`cursor-pointer rounded-xl border p-3 text-left transition ${
                              active
                                ? "border-primary-600 bg-primary-50/50 ring-1 ring-primary-600/20"
                                : "border-gray-200 bg-white hover:border-gray-300"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="inline-flex items-center gap-1 text-xs font-bold text-gray-900">
                                    <Home size={12} className="text-primary-600" />
                                    {addr.label || "Rumah"}
                                  </span>
                                  {Boolean(addr.is_default) && (
                                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                                      Utama
                                    </span>
                                  )}
                                  {active && (
                                    <span className="rounded-full bg-primary-600 px-2 py-0.5 text-[10px] font-bold text-white">
                                      Dipilih
                                    </span>
                                  )}
                                </div>
                                <p className="mt-1 text-xs font-semibold text-gray-800">
                                  {addr.recipient_name} •{" "}
                                  <span className="font-normal text-gray-600">
                                    {addr.recipient_phone}
                                  </span>
                                </p>
                                <p className="mt-0.5 line-clamp-2 text-xs text-gray-600">
                                  {addr.address_detail}
                                </p>
                                {addr.destination_label && (
                                  <p className="mt-0.5 text-[11px] font-medium text-primary-700">
                                    {addr.destination_label}
                                  </p>
                                )}
                              </div>
                              <div className="flex shrink-0 items-center gap-1">
                                {!addr.is_default && (
                                  <button
                                    type="button"
                                    onClick={(e) => handleSetDefaultAddress(e, addr)}
                                    title="Jadikan Alamat Utama"
                                    className="rounded-lg border border-gray-200 bg-white p-1.5 text-gray-500 transition hover:border-amber-300 hover:bg-amber-50 hover:text-amber-600"
                                  >
                                    <Star size={13} />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={(e) => handleDeleteAddress(e, addr)}
                                  title="Hapus Alamat"
                                  className="rounded-lg border border-gray-200 bg-white p-1.5 text-gray-400 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="grid gap-3.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-gray-600">
                      Nama Penerima *
                    </label>
                    <input
                      className="input-field"
                      placeholder="Nama lengkap penerima"
                      required
                      value={form.recipient_name}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, recipient_name: e.target.value }))
                      }
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-gray-600">
                      Nomor HP / WhatsApp *
                    </label>
                    <input
                      className="input-field"
                      placeholder="08xxxxxxxxxx"
                      required
                      value={form.recipient_phone}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, recipient_phone: e.target.value }))
                      }
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-gray-600">
                    Alamat Lengkap *
                  </label>
                  <textarea
                    className="input-field"
                    placeholder="Nama jalan, nomor rumah, RT/RW, patokan..."
                    required
                    rows={3}
                    value={form.shipping_address}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, shipping_address: e.target.value }))
                    }
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-gray-600">
                    Catatan untuk Penjual / Kurir (Opsional)
                  </label>
                  <input
                    className="input-field"
                    placeholder="Contoh: titip di satpam jika tidak ada orang"
                    value={form.notes}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, notes: e.target.value }))
                    }
                  />
                </div>
              </div>
            </section>

            <section className="card overflow-hidden">
              <div className="flex items-center justify-between border-b border-gray-100 bg-gray-50/70 px-5 py-3.5">
                <div className="flex items-center gap-3">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary-600 text-xs font-bold text-white">
                    2
                  </span>
                  <div className="flex items-center gap-2">
                    <Truck size={17} className="text-primary-600" />
                    <h2 className="font-semibold text-gray-900">
                      Pengiriman &amp; Ongkir
                    </h2>
                  </div>
                </div>
                <span className="rounded-full bg-primary-50 px-2.5 py-0.5 text-[11px] font-semibold text-primary-700">
                  J&amp;T • JNE • SiCepat • ID Express • SPX • Truck
                </span>
              </div>

              <div className="space-y-4 p-5">
                {savedRegion ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-800">
                    <div className="flex items-center gap-2 font-medium">
                      <CheckCircle2 size={15} className="shrink-0 text-emerald-600" />
                      <span>
                        Wilayah dari alamat tersimpan:{" "}
                        <strong>{savedRegion.destination_label}</strong>
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSavedRegion(null);
                        setSelectedAddressId(null);
                        setShippingServices({});
                        setShippingOptions({});
                      }}
                      className="rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50"
                    >
                      Ganti Wilayah
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div>
                        <label className="mb-1 block text-xs font-medium text-gray-600">
                          Provinsi *
                        </label>
                        <select
                          className="input-field"
                          required
                          value={selectedProvince}
                          onChange={(e) => setSelectedProvince(e.target.value)}
                          disabled={loadingRegion.provinces}
                        >
                          <option value="">
                            {loadingRegion.provinces ? "Memuat..." : "Pilih Provinsi"}
                          </option>
                          {provinces.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-medium text-gray-600">
                          Kota / Kabupaten *
                        </label>
                        <select
                          className="input-field"
                          required
                          value={selectedCity}
                          onChange={(e) => setSelectedCity(e.target.value)}
                          disabled={!selectedProvince || loadingRegion.cities}
                        >
                          <option value="">
                            {loadingRegion.cities ? "Memuat..." : "Pilih Kota"}
                          </option>
                          {cities.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-medium text-gray-600">
                          Kecamatan {districts.length > 0 ? "*" : ""}
                        </label>
                        <select
                          className="input-field"
                          required={districts.length > 0}
                          value={selectedDistrict}
                          onChange={(e) => setSelectedDistrict(e.target.value)}
                          disabled={
                            !selectedCity ||
                            loadingRegion.districts ||
                            districts.length === 0
                          }
                        >
                          <option value="">
                            {loadingRegion.districts ? "Memuat..." : "Pilih Kecamatan"}
                          </option>
                          {districts.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {destinationLabel && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-700">
                        <div className="flex items-center gap-2">
                          <CheckCircle2 size={15} />
                          <span>Tujuan pengiriman: {destinationLabel}</span>
                        </div>
                        {savedAddresses.length < 3 && (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              className="w-24 rounded-md border border-emerald-300 bg-white px-2 py-1 text-[11px] text-gray-700 outline-none focus:border-primary-500"
                              placeholder="Label (Rumah)"
                              value={addressLabel}
                              onChange={(e) => setAddressLabel(e.target.value)}
                            />
                            <button
                              type="button"
                              onClick={handleSaveCurrentAddress}
                              disabled={savingAddress}
                              className="inline-flex items-center gap-1 rounded-md bg-primary-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-primary-700 disabled:opacity-60"
                            >
                              <BookmarkCheck size={12} />
                              {savingAddress ? "Menyimpan..." : "Simpan Alamat"}
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                    {savedAddresses.length < 3 && !destinationLabel && (
                      <p className="text-[11px] text-gray-500">
                        Alamat yang dipakai saat checkout akan otomatis tersimpan ke akun Anda (maks. 3 alamat).
                      </p>
                    )}
                  </>
                )}

                {loadingShip && (
                  <div className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-gray-200 py-6 text-sm text-gray-500">
                    <Loader2 className="animate-spin text-primary-600" size={18} />
                    <span>Menghitung tarif ekspedisi yang tersedia ke tujuan Anda...</span>
                  </div>
                )}

                {shipError && (
                  <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                    <AlertCircle size={16} className="mt-0.5 shrink-0" />
                    <span>{shipError}</span>
                  </div>
                )}

                {!loadingShip && destinationId && (() => {
                  const flatServices = Object.values(shippingServices).flat();
                  const availableCodes = new Set(flatServices.map((s) => s.code));
                  const hasTruck = flatServices.some((s) => isTruckService(s));
                  const dynamicTabs = [
                    { key: "all", label: "Semua Kurir" },
                    ...[
                      { key: "jnt", label: "J&T" },
                      { key: "jne", label: "JNE" },
                      { key: "sicepat", label: "SiCepat" },
                      { key: "ide", label: "ID Express" },
                      { key: "spx", label: "SPX" },
                      { key: "sap", label: "SAP" },
                      { key: "lion", label: "Lion" },
                    ].filter((t) => availableCodes.has(t.key)),
                    ...(hasTruck ? [{ key: "truck", label: "Truck / Kargo" }] : []),
                  ];

                  return (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {dynamicTabs.map((tab) => (
                        <button
                          key={tab.key}
                          type="button"
                          onClick={() => setCourierFilter(tab.key)}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                            courierFilter === tab.key
                              ? "border-primary-600 bg-primary-50 text-primary-700"
                              : "border-gray-200 bg-white text-gray-600 hover:border-gray-300"
                          }`}
                        >
                          {["jne", "jnt", "sicepat"].includes(tab.key) && (
                            <BrandLogo brand={tab.key} size="xs" boxed={false} />
                          )}
                          <span>{tab.label}</span>
                        </button>
                      ))}
                    </div>

                    {sellerIds.map((sid) => {
                      const allServices = shippingServices[sid] || [];
                      const filteredServices =
                        courierFilter === "all"
                          ? allServices
                          : courierFilter === "truck"
                            ? allServices.filter((s) => isTruckService(s))
                            : allServices.filter((s) => s.code === courierFilter);
                      const chosen = shippingOptions[sid];

                      return (
                        <div
                          key={sid}
                          className="rounded-xl border border-gray-200 bg-gray-50/40 p-3.5"
                        >
                          <div className="mb-2.5 flex items-center justify-between text-xs">
                            <span className="flex items-center gap-1.5 font-semibold text-gray-800">
                              <Store size={14} className="text-primary-600" />
                              {sellerGroups[sid]?.name || "Toko"}
                            </span>
                            <span className="rounded-md bg-white px-2 py-0.5 text-gray-500 ring-1 ring-gray-200">
                              Berat: {sellerGroups[sid]?.weight} gr
                            </span>
                          </div>

                          {chosen?.cod_only ? (
                            <p className="rounded-lg bg-amber-50 p-2.5 text-xs text-amber-700">
                              Lokasi pickup toko belum diatur. Ongkir dihitung Rp 0.
                            </p>
                          ) : filteredServices.length === 0 ? (
                            <p className="rounded-lg bg-white p-3 text-center text-xs text-gray-500">
                              Layanan kurir ini tidak tersedia untuk rute tujuan.
                            </p>
                          ) : (
                            <div className="grid max-h-56 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                              {filteredServices.map((svc, idx) => {
                                const isSelected =
                                  chosen?.courier === svc.code &&
                                  chosen?.service === svc.service &&
                                  chosen?.cost === svc.cost;
                                const meta = COURIER_META[svc.code] || {
                                  label: svc.code.toUpperCase(),
                                  badge: "bg-gray-100 text-gray-700 border-gray-200",
                                };
                                return (
                                  <button
                                    key={`${svc.code}-${svc.service}-${idx}`}
                                    type="button"
                                    onClick={() => selectShippingService(sid, svc)}
                                    className={`flex flex-col justify-between rounded-xl border p-3 text-left transition ${
                                      isSelected
                                        ? "border-primary-600 bg-primary-50/70 ring-2 ring-primary-100"
                                        : "border-gray-200 bg-white hover:border-gray-300"
                                    }`}
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <div className="flex items-center gap-2">
                                        <BrandLogo brand={svc.code} size="xs" />
                                        <span className="text-xs font-bold text-gray-900">
                                          {svc.service}
                                        </span>
                                      </div>
                                      {isSelected && (
                                        <CheckCircle2
                                          size={16}
                                          className="shrink-0 text-primary-600"
                                        />
                                      )}
                                    </div>
                                    <p className="mt-1.5 line-clamp-1 text-xs text-gray-500">
                                      {svc.description}
                                    </p>
                                    <div className="mt-2 flex items-center justify-between">
                                      <span className="text-[11px] text-gray-500">
                                        Est. {svc.etd || "-"}
                                      </span>
                                      <span className="text-sm font-bold text-primary-700">
                                        {formatCurrency(svc.cost)}
                                      </span>
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  );
                })()}
              </div>
            </section>

            <section className="card overflow-hidden">
              <div className="flex items-center justify-between border-b border-gray-100 bg-gray-50/70 px-5 py-3.5">
                <div className="flex items-center gap-3">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary-600 text-xs font-bold text-white">
                    3
                  </span>
                  <div className="flex items-center gap-2">
                    <CreditCard size={17} className="text-primary-600" />
                    <h2 className="font-semibold text-gray-900">
                      Metode Pembayaran
                    </h2>
                  </div>
                </div>
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                  Verifikasi Otomatis
                </span>
              </div>

              <div className="space-y-4 p-5">
                <div>
                  <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-gray-400">
                    Pembayaran Instan (DOKU)
                  </p>
                  <div className="grid gap-3">
                    <label
                      className={`group flex cursor-pointer items-start gap-3.5 rounded-2xl border-2 p-4 transition ${
                        paymentType === "doku_qris"
                          ? "border-primary-600 bg-primary-50/60 shadow-sm"
                          : "border-gray-200 bg-white hover:border-primary-200"
                      }`}
                    >
                      <input
                        type="radio"
                        name="payment"
                        value="doku_qris"
                        checked={paymentType === "doku_qris"}
                        onChange={() => setPaymentType("doku_qris")}
                        className="mt-1 h-4 w-4 accent-primary-600"
                      />
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-primary-600 to-primary-800 text-white shadow-sm">
                        <QrCode size={22} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-gray-900">
                              QRIS (Scan QR)
                            </span>
                            <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-700">
                              Populer • Instan
                            </span>
                          </div>
                          <BrandLogo brand="qris" size="sm" />
                        </div>
                        <p className="mt-1 text-xs text-gray-500">
                          Scan kode QR langsung dari aplikasi e-wallet atau mobile banking apa saja.
                        </p>
                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                          {QRIS_WALLETS.map((w) => (
                            <BrandLogo key={w} brand={w} size="xs" />
                          ))}
                        </div>
                      </div>
                    </label>

                    <label
                      className={`group flex cursor-pointer items-start gap-3.5 rounded-2xl border-2 p-4 transition ${
                        paymentType === "doku_va"
                          ? "border-primary-600 bg-primary-50/60 shadow-sm"
                          : "border-gray-200 bg-white hover:border-primary-200"
                      }`}
                    >
                      <input
                        type="radio"
                        name="payment"
                        value="doku_va"
                        checked={paymentType === "doku_va"}
                        onChange={() => setPaymentType("doku_va")}
                        className="mt-1 h-4 w-4 accent-primary-600"
                      />
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-blue-700 text-white shadow-sm">
                        <CreditCard size={22} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-gray-900">
                              Virtual Account (Transfer Bank)
                            </span>
                            <span className="rounded-md bg-blue-100 px-2 py-0.5 text-[10px] font-bold uppercase text-blue-700">
                              Otomatis
                            </span>
                          </div>
                          <BrandLogo brand="doku" size="sm" />
                        </div>
                        <p className="mt-1 text-xs text-gray-500">
                          Bayar via nomor Virtual Account dari ATM, m-Banking, atau Internet Banking.
                        </p>
                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                          {VA_BANKS.map((bank) => (
                            <BrandLogo key={bank} brand={bank} size="xs" />
                          ))}
                        </div>
                      </div>
                    </label>
                  </div>
                </div>

                <div>
                  <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-gray-400">
                    Metode Lainnya
                  </p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label
                      className={`flex cursor-pointer items-center gap-3 rounded-2xl border-2 p-3.5 transition ${
                        paymentType === "balance"
                          ? "border-primary-600 bg-primary-50/60"
                          : "border-gray-200 bg-white hover:border-primary-200"
                      }`}
                    >
                      <input
                        type="radio"
                        name="payment"
                        value="balance"
                        checked={paymentType === "balance"}
                        onChange={() => setPaymentType("balance")}
                        className="h-4 w-4 accent-primary-600"
                      />
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                        <Wallet size={18} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-gray-900">
                          Saldo Akun
                        </p>
                        <p
                          className={`text-xs font-medium ${
                            userBalance < grandTotal
                              ? "text-red-500"
                              : "text-emerald-600"
                          }`}
                        >
                          {formatCurrency(userBalance)}
                        </p>
                      </div>
                    </label>

                    <label
                      className={`flex cursor-pointer items-center gap-3 rounded-2xl border-2 p-3.5 transition ${
                        paymentType === "cod"
                          ? "border-primary-600 bg-primary-50/60"
                          : "border-gray-200 bg-white hover:border-primary-200"
                      }`}
                    >
                      <input
                        type="radio"
                        name="payment"
                        value="cod"
                        checked={paymentType === "cod"}
                        onChange={() => setPaymentType("cod")}
                        className="h-4 w-4 accent-primary-600"
                      />
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                        <Banknote size={18} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-gray-900">
                          COD
                        </p>
                        <p className="text-xs text-gray-500">
                          Bayar tunai di tempat
                        </p>
                      </div>
                    </label>
                  </div>
                </div>
              </div>
            </section>
          </div>

          <div className="lg:col-span-5">
            <div className="card overflow-hidden lg:sticky lg:top-24">
              <div className="flex items-center justify-between border-b border-gray-100 bg-gray-50/70 px-5 py-3.5">
                <h2 className="flex items-center gap-2 font-semibold text-gray-900">
                  <Package size={17} className="text-primary-600" />
                  Ringkasan Pesanan ({items.reduce((s, i) => s + i.quantity, 0)} item)
                </h2>
              </div>

              <div className="max-h-72 divide-y divide-gray-100 overflow-y-auto px-5">
                {items.map((i) => (
                  <div
                    key={i.variant_id}
                    className="flex items-center gap-3 py-3.5"
                  >
                    <img
                      src={
                        assetUrl(i.image) ||
                        "https://placehold.co/80x80?text=Produk"
                      }
                      alt={i.product_name}
                      className="h-14 w-14 shrink-0 rounded-xl border border-gray-100 object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-1 text-sm font-semibold text-gray-900">
                        {i.product_name}
                      </p>
                      <p className="text-xs text-gray-500">
                        {[i.model, i.variant_name].filter(Boolean).join(" • ")}
                      </p>
                      <div className="mt-1.5 flex items-center justify-between gap-2">
                        <div className="flex items-center rounded-lg border border-gray-200 bg-white">
                          <button
                            type="button"
                            onClick={() =>
                              updateQty(i.variant_id, Math.max(1, i.quantity - 1))
                            }
                            className="p-1 text-gray-500 hover:text-primary-600"
                          >
                            <Minus size={12} />
                          </button>
                          <QuantityInput
                            value={i.quantity}
                            max={i.stock}
                            onChange={(qty) => updateQty(i.variant_id, qty)}
                            className="w-9 border-0 bg-transparent !py-0.5 text-center text-xs font-semibold shadow-none focus:ring-0"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateQty(
                                i.variant_id,
                                Math.min(i.stock, i.quantity + 1),
                              )
                            }
                            className="p-1 text-gray-500 hover:text-primary-600"
                          >
                            <Plus size={12} />
                          </button>
                        </div>
                        <span className="text-sm font-bold text-gray-900">
                          {formatCurrency(i.price * i.quantity)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-3 border-t border-gray-100 bg-gray-50/40 p-5">
                <div className="space-y-2 rounded-xl bg-white p-3.5 text-xs ring-1 ring-gray-100">
                  <div className="flex items-center justify-between text-gray-600">
                    <span>Metode Pembayaran</span>
                    <span className="font-semibold text-gray-900">
                      {paymentSummaryLabel}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-gray-600">
                    <span>Ekspedisi</span>
                    <span className="font-semibold text-gray-900">
                      {Object.values(shippingOptions).length > 0
                        ? Object.values(shippingOptions)
                            .map((o) =>
                              `${String(o.courier || "").toUpperCase()} ${o.service || ""}`.trim(),
                            )
                            .join(", ")
                        : "Belum dipilih"}
                    </span>
                  </div>
                </div>

                <div className="space-y-1.5 text-sm">
                  <div className="flex justify-between text-gray-600">
                    <span>Subtotal Produk</span>
                    <span className="font-medium text-gray-900">
                      {formatCurrency(total)}
                    </span>
                  </div>
                  <div className="flex justify-between text-gray-600">
                    <span>Ongkos Kirim</span>
                    <span className="font-medium text-gray-900">
                      {formatCurrency(totalShipping)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-t border-gray-200 pt-2.5">
                    <span className="font-semibold text-gray-900">
                      Total Bayar
                    </span>
                    <span className="text-xl font-extrabold text-primary-600">
                      {formatCurrency(grandTotal)}
                    </span>
                  </div>
                </div>

                {insufficientBalance && (
                  <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-600">
                    Saldo Anda ({formatCurrency(userBalance)}) kurang dari total bayar. Pilih QRIS atau Virtual Account.
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting || loadingShip || insufficientBalance}
                  className="btn-primary w-full py-3.5 text-sm shadow-md shadow-primary-600/20"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="animate-spin" size={17} /> Memproses
                      Pembayaran...
                    </>
                  ) : (
                    <>
                      {paymentType === "doku_qris" && <QrCode size={17} />}
                      {paymentType === "doku_va" && <CreditCard size={17} />}
                      <span>
                        {ctaLabel} • {formatCurrency(grandTotal)}
                      </span>
                    </>
                  )}
                </button>

                <p className="flex items-center justify-center gap-1.5 text-center text-[11px] text-gray-400">
                  <ShieldCheck size={13} className="text-emerald-500" />
                  Pembayaran QRIS &amp; Virtual Account diproses aman via DOKU
                </p>
              </div>
            </div>
          </div>
        </form>
      </main>
      <Footer />
    </div>
  );
}
