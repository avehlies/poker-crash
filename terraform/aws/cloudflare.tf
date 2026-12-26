resource "cloudflare_dns_record" "web" {
  zone_id = var.cloudflare_zone_id
  name    = var.domain
  type    = "A"
  content = aws_eip.k3s.public_ip
  proxied = true
  ttl     = 1 # "automatic"; required for proxied records
}

# These two apply to the whole zone, not just var.domain.
# Cloudflare checks the origin certificate (the Origin CA one in secrets.tf).
resource "cloudflare_zone_setting" "ssl" {
  count      = var.manage_zone_settings ? 1 : 0
  zone_id    = var.cloudflare_zone_id
  setting_id = "ssl"
  value      = "strict"
}

resource "cloudflare_zone_setting" "always_use_https" {
  count      = var.manage_zone_settings ? 1 : 0
  zone_id    = var.cloudflare_zone_id
  setting_id = "always_use_https"
  value      = "on"
}
