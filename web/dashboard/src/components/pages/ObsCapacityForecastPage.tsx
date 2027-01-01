// Copyright 2027 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import { withAuroraPage } from '../layout/AuroraPage';
import CapacityForecastPanel from '../CapacityForecastPanel';

function ObsCapacityForecastPage() {
  return (
    <div className="apple-chapter">
      <CapacityForecastPanel />
    </div>
  );
}

export default withAuroraPage('obs-capacity-forecast', ObsCapacityForecastPage);
