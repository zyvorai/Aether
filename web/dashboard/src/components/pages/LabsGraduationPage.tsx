// Copyright 2027 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import { withAuroraPage } from '../layout/AuroraPage';
import LabsGraduationPanel from '../LabsGraduationPanel';

function LabsGraduationPage() {
  return (
    <div className="apple-chapter">
      <LabsGraduationPanel />
    </div>
  );
}

export default withAuroraPage('labs-graduation', LabsGraduationPage);
