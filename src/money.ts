/**
 * Money on the multi-stop routes travels as integer minor units in a decimal
 * string (`{ amountMinor: "250000", currency: "NGN" }` is NGN 2,500.00), so
 * no amount ever passes through a float. These helpers convert to and from
 * `bigint` without losing precision.
 */

/** Money as the API sends it: integer minor units as a string, ISO 4217 code. */
export type MoneyWire = {
    readonly amountMinor: string;
    readonly currency: string;
};

/** Money as the API accepts it (`payOnDelivery.amount`): non-negative minor units. */
export type MoneyInput = {
    amountMinor: string;
    currency: string;
};

const WIRE_MINOR = /^-?(0|[1-9][0-9]*)$/;
/** The server's input rule: 0, or up to 18 digits without a leading zero. */
const INPUT_MINOR = /^(0|[1-9][0-9]{0,17})$/;
const CURRENCY = /^[A-Z]{3}$/;

/**
 * The amount of a `MoneyWire` as a `bigint` of minor units.
 * Throws `RangeError` when `amountMinor` is not an integer string. O(digits).
 */
export function parseMinorUnits(money: MoneyWire): bigint {
    if (!WIRE_MINOR.test(money.amountMinor)) {
        throw new RangeError(
            `amountMinor must be an integer string, got "${money.amountMinor}"`,
        );
    }
    return BigInt(money.amountMinor);
}

/**
 * A `MoneyInput` from integer minor units (`bigint`, or a safe integer
 * `number`). Throws `RangeError` for a negative, fractional, unsafe or
 * over-long amount and `TypeError` for a currency that is not three upper-case
 * letters, before anything is sent. O(digits).
 */
export function minorUnits(amount: bigint | number, currency: string): MoneyInput {
    if (typeof amount === "number" && !Number.isSafeInteger(amount)) {
        throw new RangeError(
            "amount must be a safe integer of minor units; pass a bigint for larger amounts",
        );
    }
    const text = BigInt(amount).toString();
    if (!INPUT_MINOR.test(text)) {
        throw new RangeError(
            "amount must be 0 or a positive integer of at most 18 digits",
        );
    }
    if (!CURRENCY.test(currency)) {
        throw new TypeError("currency must be an ISO 4217 code such as NGN");
    }
    return { amountMinor: text, currency };
}
