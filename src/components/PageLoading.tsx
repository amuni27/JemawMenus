/** AGF-S2-40: shown while the code of an owner, sign-in or Super Admin page is on its way. Guest pages never need it. */
export default function PageLoading({ fullPage = false }: { fullPage?: boolean }) {
    return (
        <div role="status" className={`flex items-center justify-center text-gray-600 ${fullPage ? "min-h-screen" : "py-10"}`}>
            Loading…
        </div>
    );
}
