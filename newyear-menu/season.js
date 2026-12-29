/* QRコードを年末年始の営業期間後も有効にする。基準は日本時間。 */
if (Date.now() >= Date.parse("2027-01-04T00:00:00+09:00")) {
  window.location.replace("/#menu");
}
