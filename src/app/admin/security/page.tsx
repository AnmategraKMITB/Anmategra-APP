import { AdminGuard } from '~/app/_components/admin/admin-guard';
import { SecurityPage } from '~/app/_components/admin/security-page';

export default function AdminSecurityPage() {
  return (
    <AdminGuard permission="security.read">
      <SecurityPage />
    </AdminGuard>
  );
}
